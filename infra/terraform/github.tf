variable "github_oidc_provider_arn" {
  type        = string
  default     = ""
  description = "Existing token.actions.githubusercontent.com provider ARN. Empty disables GitHub deployment."
}
data "aws_caller_identity" "current" {}
locals {
  regional_arn = "arn:aws:ecs:${var.aws_region}:${data.aws_caller_identity.current.account_id}"
}
resource "aws_iam_role" "github" {
  count = var.github_oidc_provider_arn == "" ? 0 : 1
  name  = "${local.name}-github"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = var.github_oidc_provider_arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = { StringEquals = {
        "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
        "token.actions.githubusercontent.com:sub" = "repo:Tnav19/InfraMesh:environment:mumbai"
      } }
    }]
  })
}
resource "aws_iam_role_policy" "github" {
  count = length(aws_iam_role.github)
  role  = aws_iam_role.github[0].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["ecr:GetAuthorizationToken", "ecs:RegisterTaskDefinition", "ecs:DescribeTaskDefinition"], Resource = "*" },
      { Effect = "Allow", Action = ["ecr:DescribeImages", "ecr:InitiateLayerUpload", "ecr:UploadLayerPart", "ecr:CompleteLayerUpload", "ecr:BatchCheckLayerAvailability", "ecr:PutImage", "ecr:BatchGetImage"], Resource = [for r in aws_ecr_repository.app : r.arn] },
      { Effect = "Allow", Action = ["ecs:UpdateService", "ecs:DescribeServices"], Resource = [for s in ["app", "worker"] : "${local.regional_arn}:service/${local.name}/${local.name}-${s}"] },
      { Effect = "Allow", Action = "ecs:DescribeTasks", Resource = "${local.regional_arn}:task/${local.name}/*" },
      { Effect = "Allow", Action = "ecs:RunTask", Resource = "${local.regional_arn}:task-definition/${local.name}-migrate:*", Condition = { ArnEquals = { "ecs:cluster" = aws_ecs_cluster.main.arn } } },
      { Effect = "Allow", Action = "iam:PassRole", Resource = concat([aws_iam_role.worker.arn], [for r in aws_iam_role.execution : r.arn]), Condition = { StringEquals = { "iam:PassedToService" = "ecs-tasks.amazonaws.com" } } }
    ]
  })
}
output "github_role" {
  value = one(aws_iam_role.github[*].arn)
}
