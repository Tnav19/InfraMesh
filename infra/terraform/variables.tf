variable "environment" {
  description = "Deployment environment name (staging or production)."
  type        = string
  default     = "production"

  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "environment must be staging or production."
  }
}

variable "aws_region" {
  description = "Primary AWS region."
  type        = string
  default     = "us-east-1"
}

variable "vpc_cidr" {
  description = "CIDR block for the dedicated InfraMesh VPC."
  type        = string
  default     = "10.40.0.0/16"
}

variable "db_instance_class" {
  description = "RDS PostgreSQL 17 instance class."
  type        = string
  default     = "db.t4g.small"
}

variable "db_allocated_storage" {
  description = "Initial RDS gp3 storage in GiB."
  type        = number
  default     = 50
}

variable "db_multi_az" {
  description = "Enable Multi-AZ standby for PostgreSQL."
  type        = bool
  default     = true
}

variable "db_backup_retention_days" {
  description = "Automated RDS backup retention in days."
  type        = number
  default     = 14
}

variable "log_retention_days" {
  description = "CloudWatch log retention in days."
  type        = number
  default     = 30
}

variable "allow_live_clouds" {
  description = "Allow authorized live cloud sync in the worker role."
  type        = bool
  default     = false
}

variable "customer_role_arns" {
  description = "Specific customer IAM role ARNs the worker is permitted to assume."
  type        = list(string)
  default     = []
}
