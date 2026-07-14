terraform {
  required_version = ">= 1.5"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  # Remote state is strongly recommended over local state for anything
  # beyond a solo experiment — local state has no locking, so two people
  # (or a person + CI) applying at once can corrupt it. Uncomment and
  # point at an S3 bucket + DynamoDB lock table you've created ahead of
  # time (chicken-and-egg: that bucket itself typically isn't managed by
  # this same Terraform config).
  #
  # backend "s3" {
  #   bucket         = "your-terraform-state-bucket"
  #   key            = "socialapp/terraform.tfstate"
  #   region         = "us-east-1"
  #   dynamodb_table = "terraform-locks"
  #   encrypt        = true
  # }
}

provider "aws" {
  region = var.aws_region
}
