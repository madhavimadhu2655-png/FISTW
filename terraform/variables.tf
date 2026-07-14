variable "aws_region" {
  description = "AWS region to deploy into"
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Prefix used for naming all resources"
  type        = string
  default     = "socialapp"
}

variable "environment" {
  description = "Deployment environment name (e.g. staging, production)"
  type        = string
  default     = "production"
}

variable "db_username" {
  description = "RDS master username"
  type        = string
  default     = "socialapp"
}

variable "db_password" {
  description = "RDS master password — pass via TF_VAR_db_password env var or a .tfvars file that is NOT committed, never hardcode this"
  type        = string
  sensitive   = true
}

variable "jwt_access_secret" {
  description = "Secret for signing access tokens"
  type        = string
  sensitive   = true
}

variable "jwt_refresh_secret" {
  description = "Secret for signing refresh tokens"
  type        = string
  sensitive   = true
}

variable "backend_image" {
  description = "Full backend image URI (e.g. from ECR, pushed by CI). Leave blank on first apply — see README."
  type        = string
  default     = ""
}

variable "frontend_image" {
  description = "Full frontend image URI (e.g. from ECR, pushed by CI). Leave blank on first apply — see README."
  type        = string
  default     = ""
}

variable "backend_desired_count" {
  description = "Number of backend Fargate tasks to run"
  type        = number
  default     = 2
}

variable "frontend_desired_count" {
  description = "Number of frontend Fargate tasks to run"
  type        = number
  default     = 2
}

variable "db_instance_class" {
  description = "RDS instance class"
  type        = string
  default     = "db.t4g.micro"
}

variable "redis_node_type" {
  description = "ElastiCache node type"
  type        = string
  default     = "cache.t4g.micro"
}
