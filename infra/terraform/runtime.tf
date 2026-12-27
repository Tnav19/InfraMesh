variable "smtp_host" { type = string }
variable "smtp_user" { type = string }
variable "smtp_from" { type = string }
variable "images" {
  type    = map(string)
  default = {}
  validation {
    condition     = length(var.images) == 0 || (length(var.images) == 3 && alltrue([for s in ["api", "worker", "web"] : can(regex("^sha256:[0-9a-f]{64}$", var.images[s]))]))
    error_message = "Provide all three immutable API, web and worker digests."
  }
}
variable "start_services" {
  type    = bool
  default = false
}
resource "aws_ecr_repository" "app" {
  for_each             = toset(["api", "worker", "web"])
  name                 = "${local.name}/${each.key}"
  image_tag_mutability = "IMMUTABLE"
  image_scanning_configuration { scan_on_push = true }
}
resource "aws_ecs_cluster" "main" {
  name = local.name
}
resource "random_password" "login" {
  for_each = toset(["api", "jobs", "sync"])
  length   = 48
  special  = false
}
resource "random_id" "key" {
  for_each    = toset(["jwt_secret", "mfa_encryption_key", "metrics_token"])
  byte_length = 32
}
locals {
  db_host = "${aws_db_instance.postgres.endpoint}/inframesh?sslmode=require"
  secrets = merge(
    { for k, v in random_id.key : k => v.hex },
    { for k, v in random_password.login : "${k}_password" => v.result },
    { for k, v in random_password.login : "${k == "sync" ? "worker" : k}_database_url" => "postgres://inframesh_${k}_login:${v.result}@${local.db_host}" },
    { admin_url = "postgres://inframesh_admin:${random_password.db_admin.result}@${local.db_host}" }
  )
  grants = {
    app     = { API_DATABASE_URL = "api_database_url", JOBS_DATABASE_URL = "jobs_database_url", SMTP_PASSWORD = "smtp_password", JWT_SECRET = "jwt_secret", MFA_ENCRYPTION_KEY = "mfa_encryption_key", METRICS_TOKEN = "metrics_token" }
    worker  = { DATABASE_URL = "worker_database_url" }
    migrate = { DATABASE_URL = "admin_url", API_DB_PASSWORD = "api_password", JOBS_DB_PASSWORD = "jobs_password", SYNC_DB_PASSWORD = "sync_password" }
  }
  containers = { app = ["api", "web"], worker = ["worker"], migrate = ["api"] }
  common     = { APP_ENV = "production", ALLOW_LIVE_WRITES = "false", ALLOW_PROVIDER_STACKS = "false", ALLOW_LIVE_CLOUDS = tostring(var.allow_live_clouds) }
  config = {
    web = { HOSTNAME = "0.0.0.0", PORT = "3000" }
    api = merge(local.common, {
      APP_HOST     = "127.0.0.1", APP_PORT = "8080", DATABASE_MAX_CONNECTIONS = "10", JWT_EXPIRATION_SECONDS = "900", MIGRATIONS_EXTERNAL = "true",
      FRONTEND_URL = "https://${aws_cloudfront_distribution.app.domain_name}",
      SMTP_TLS     = "true", SMTP_PORT = "587", SMTP_HOST = var.smtp_host, SMTP_USER = var.smtp_user, SMTP_FROM = var.smtp_from
    })
    worker = merge(local.common, { AWS_REGION = var.aws_region, AWS_EC2_METADATA_DISABLED = "true" })
  }
}
resource "aws_secretsmanager_secret_version" "runtime" {
  for_each      = nonsensitive(toset(keys(local.secrets)))
  secret_id     = aws_secretsmanager_secret.app[each.key].id
  secret_string = local.secrets[each.key]
}
resource "aws_iam_role" "execution" {
  for_each           = local.grants
  name               = "${local.name}-exec-${each.key}"
  assume_role_policy = data.aws_iam_policy_document.worker_trust.json
}
resource "aws_iam_role_policy" "execution" {
  for_each = local.grants
  role     = aws_iam_role.execution[each.key].id
  policy = jsonencode({ Version = "2012-10-17", Statement = [
    { Effect = "Allow", Action = ["ecr:GetAuthorizationToken"], Resource = "*" },
    { Effect = "Allow", Action = ["ecr:GetDownloadUrlForLayer", "ecr:BatchGetImage", "ecr:BatchCheckLayerAvailability"], Resource = [for s in local.containers[each.key] : aws_ecr_repository.app[s].arn] },
    { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = [for s in local.containers[each.key] : "${aws_cloudwatch_log_group.service[s].arn}:*"] },
    { Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = [for s in values(each.value) : aws_secretsmanager_secret.app[s].arn] }
  ] })
}
resource "aws_ecs_task_definition" "task" {
  for_each                 = length(var.images) == 0 ? {} : local.containers
  family                   = "${local.name}-${each.key}"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "512"
  memory                   = "1024"
  execution_role_arn       = aws_iam_role.execution[each.key].arn
  task_role_arn            = each.key == "worker" ? aws_iam_role.worker.arn : null
  container_definitions = jsonencode([for s in each.value : {
    name             = s
    image            = "${aws_ecr_repository.app[s].repository_url}@${var.images[s]}"
    essential        = true
    command          = each.key == "migrate" ? ["migrate"] : null
    portMappings     = s == "web" ? [{ containerPort = 3000, protocol = "tcp" }] : []
    environment      = [for k, v in local.config[s] : { name = k, value = v }]
    secrets          = [for k, v in local.grants[each.key] : { name = k, valueFrom = aws_secretsmanager_secret.app[v].arn } if s != "web"]
    logConfiguration = { logDriver = "awslogs", options = { "awslogs-group" = aws_cloudwatch_log_group.service[s].name, "awslogs-region" = var.aws_region, "awslogs-stream-prefix" = each.key } }
  }])
  depends_on = [aws_iam_role_policy.execution, aws_secretsmanager_secret_version.runtime]
}
resource "aws_ecs_service" "app" {
  for_each                          = var.start_services ? toset(["app", "worker"]) : toset([])
  name                              = "${local.name}-${each.key}"
  cluster                           = aws_ecs_cluster.main.id
  task_definition                   = aws_ecs_task_definition.task[each.key].arn
  launch_type                       = "FARGATE"
  desired_count                     = 1
  wait_for_steady_state             = true
  health_check_grace_period_seconds = each.key == "app" ? 90 : null
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }
  network_configuration {
    subnets          = aws_subnet.public[*].id
    security_groups  = [aws_security_group.app.id]
    assign_public_ip = true
  }
  dynamic "load_balancer" {
    for_each = each.key == "app" ? [1] : []
    content {
      target_group_arn = aws_lb_target_group.web.arn
      container_name   = "web"
      container_port   = 3000
    }
  }
  depends_on = [aws_lb_listener.web, aws_route_table_association.outbound]
}
output "migration_network" {
  value = { awsvpcConfiguration = { subnets = aws_subnet.public[*].id, securityGroups = [aws_security_group.app.id], assignPublicIp = "ENABLED" } }
}
