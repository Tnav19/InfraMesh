output "vpc_id" {
  value = aws_vpc.main.id
}

output "db_endpoint" {
  value = aws_db_instance.postgres.endpoint
}

output "secret_arns" {
  value = { for k, s in aws_secretsmanager_secret.app : k => s.arn }
}

output "worker_role_arn" {
  value = aws_iam_role.worker.arn
}

output "log_groups" {
  value = { for k, g in aws_cloudwatch_log_group.service : k => g.name }
}
