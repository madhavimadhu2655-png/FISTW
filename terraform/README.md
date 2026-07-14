# Terraform — AWS deployment

Provisions: VPC (public/private subnets across 2 AZs, NAT gateway), RDS
Postgres, ElastiCache Redis, an S3 bucket for media, ECR repos, an ALB, and
an ECS Fargate cluster running the backend and frontend as services.

## What this is NOT

- Not multi-region, not multi-AZ RDS (both are one-line changes —
  `multi_az = true` and duplicating the NAT gateway — but cost more)
- Not HTTPS out of the box — needs a domain + ACM certificate, which this
  config can't provision on your behalf
- Not a Kubernetes deployment — this uses ECS Fargate. A `k8s/` manifest
  set (Deployments, Services, Ingress, HPA) is a reasonable alternative
  path if you'd rather run on EKS/GKE than ECS; not included here to avoid
  maintaining two parallel deployment targets in a starter
- Not free — RDS + ElastiCache + NAT Gateway + ALB run whether or not
  they're serving traffic. Expect roughly $80-150/month at the smallest
  sizes in this config (before Fargate task costs). Destroy the stack
  (`terraform destroy`) when you're done experimenting.

## First-time deploy sequence

Chicken-and-egg problem: ECS needs images in ECR, but ECR needs to exist
before you can push to it, and the task definitions reference an image
that must exist before the service can start healthy tasks. Sequence:

1. `terraform apply -target=aws_ecr_repository.backend -target=aws_ecr_repository.frontend`
   — create just the ECR repos first
2. Build and push images to those repos (see `.github/workflows/deploy.yml`
   for the CI version, or do it manually with `docker build` + `docker push`)
3. `terraform apply` — everything else, now that images exist to deploy

## Required variables

Set these via environment variables (`TF_VAR_db_password=...`) or a
`terraform.tfvars` file that is **not committed** (add it to `.gitignore`):

```
db_password         = "..."
jwt_access_secret    = "..."
jwt_refresh_secret   = "..."
```

## Apply

```bash
cd terraform
terraform init
terraform plan   # review before applying anything that costs money
terraform apply
```

## After the first successful deploy

- Point a domain's CNAME/ALIAS at the `alb_dns_name` output
- Add an HTTPS listener with an ACM certificate for that domain, and
  redirect the HTTP listener to it
- Update `CORS_ORIGIN` in `ecs.tf` and `NEXT_PUBLIC_API_URL` (frontend
  build arg) to the real domain instead of the ALB's default DNS name
- Consider moving secrets (DB password, JWT secrets, Stripe/OpenAI keys)
  into AWS Secrets Manager and referencing them via `secrets` (not
  `environment`) in the ECS task definitions — this config passes them as
  plain environment variables for simplicity, which means they're visible
  in the ECS console/API to anyone with read access to the task
  definition
