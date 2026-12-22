data "aws_availability_zones" "available" {
  state = "available"
}

data "aws_caller_identity" "current" {}

locals {
  ai_provider_secret_keys   = ["OPENAI_API_KEY", "GEMINI_API_KEY", "PHOTOROOM_API_KEY", "FIRECRAWL_API_KEY"]
  execution_secret_arns     = distinct(compact([var.runtime_secret_arn, var.ai_provider_secret_arn]))
  azs                       = slice(data.aws_availability_zones.available.names, 0, 2)
  cloudwatch_log_group_name = var.create_cloudwatch_log_group ? aws_cloudwatch_log_group.api[0].name : var.existing_cloudwatch_log_group_name
  ecr_repository_url        = var.create_ecr_repository ? aws_ecr_repository.api[0].repository_url : var.existing_ecr_repository_url
}

resource "aws_vpc" "this" {
  cidr_block           = "10.40.0.0/16"
  enable_dns_hostnames = true
  enable_dns_support   = true
  tags                 = { Name = "${var.project_name}-vpc" }
}

resource "aws_internet_gateway" "this" {
  vpc_id = aws_vpc.this.id
  tags   = { Name = "${var.project_name}-igw" }
}

resource "aws_subnet" "public" {
  count                   = 2
  vpc_id                  = aws_vpc.this.id
  cidr_block              = cidrsubnet(aws_vpc.this.cidr_block, 8, count.index)
  availability_zone       = local.azs[count.index]
  map_public_ip_on_launch = true
  tags                    = { Name = "${var.project_name}-public-${count.index + 1}" }
}

resource "aws_subnet" "private" {
  count             = 2
  vpc_id            = aws_vpc.this.id
  cidr_block        = cidrsubnet(aws_vpc.this.cidr_block, 8, count.index + 10)
  availability_zone = local.azs[count.index]
  tags              = { Name = "${var.project_name}-private-${count.index + 1}" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.this.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.this.id
  }
}

resource "aws_route_table_association" "public" {
  count          = 2
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

resource "aws_s3_bucket" "uploads" {
  bucket_prefix = "${var.project_name}-uploads-"
}

resource "aws_s3_bucket_public_access_block" "uploads" {
  bucket                  = aws_s3_bucket.uploads.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  rule {
    id     = "expire-noncurrent-uploads"
    status = "Enabled"

    filter {}

    noncurrent_version_expiration {
      noncurrent_days = 30
    }
  }
}

resource "aws_s3_bucket_cors_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  cors_rule {
    allowed_headers = ["*"]
    allowed_methods = ["GET", "HEAD", "PUT", "POST"]
    allowed_origins = split(",", var.cors_allow_origins)
    expose_headers  = ["ETag"]
    max_age_seconds = 3000
  }
}

resource "aws_ecr_repository" "api" {
  count                = var.create_ecr_repository ? 1 : 0
  name                 = "${var.project_name}-api"
  image_tag_mutability = "MUTABLE"
}

resource "aws_cloudwatch_log_group" "api" {
  count             = var.create_cloudwatch_log_group ? 1 : 0
  name              = "/ecs/${var.project_name}"
  retention_in_days = 14
}

resource "aws_security_group" "alb" {
  name        = "${var.project_name}-alb-sg"
  description = "ALB security group"
  vpc_id      = aws_vpc.this.id

  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "ecs" {
  name   = "${var.project_name}-ecs-sg"
  vpc_id = aws_vpc.this.id

  ingress {
    from_port       = 8000
    to_port         = 8000
    protocol        = "tcp"
    security_groups = [aws_security_group.alb.id]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "rds" {
  name   = "${var.project_name}-rds-sg"
  vpc_id = aws_vpc.this.id

  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.ecs.id]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_db_subnet_group" "this" {
  name       = "${var.project_name}-db-subnets"
  subnet_ids = aws_subnet.private[*].id
}

resource "aws_db_instance" "postgres" {
  identifier                = "${var.project_name}-postgres"
  engine                    = "postgres"
  engine_version            = "16"
  instance_class            = var.db_instance_class
  allocated_storage         = var.db_allocated_storage
  max_allocated_storage     = var.db_max_allocated_storage
  multi_az                  = var.db_multi_az
  backup_retention_period   = var.db_backup_retention_days
  deletion_protection       = var.db_deletion_protection
  copy_tags_to_snapshot     = true
  db_name                   = var.db_name
  username                  = var.db_username
  password                  = var.db_password
  db_subnet_group_name      = aws_db_subnet_group.this.name
  vpc_security_group_ids    = [aws_security_group.rds.id]
  skip_final_snapshot       = var.db_skip_final_snapshot
  final_snapshot_identifier = var.db_skip_final_snapshot ? null : "${var.project_name}-postgres-final"
  publicly_accessible       = false
}

resource "aws_iam_role" "ecs_task_execution" {
  name = "${var.project_name}-task-execution-role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "ecs_task_execution" {
  role       = aws_iam_role.ecs_task_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role" "ecs_task" {
  name = "${var.project_name}-task-role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "ecs_task_s3" {
  name = "${var.project_name}-task-s3-policy"
  role = aws_iam_role.ecs_task.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = ["s3:PutObject", "s3:GetObject", "s3:ListBucket"]
        Resource = [
          aws_s3_bucket.uploads.arn,
          "${aws_s3_bucket.uploads.arn}/*"
        ]
      }
    ]
  })
}

resource "aws_sqs_queue" "analysis_dlq" {
  count                     = var.analysis_queue_enabled ? 1 : 0
  name                      = "${var.app_env == "prod" ? "valueai-prod" : var.project_name}-analysis-dlq"
  message_retention_seconds = 1209600
}

resource "aws_sqs_queue" "analysis" {
  count                      = var.analysis_queue_enabled ? 1 : 0
  name                       = "${var.app_env == "prod" ? "valueai-prod" : var.project_name}-analysis"
  visibility_timeout_seconds = 600
  receive_wait_time_seconds  = 20
  message_retention_seconds  = 345600
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.analysis_dlq[0].arn
    maxReceiveCount     = 3
  })
}

resource "aws_iam_role_policy" "ecs_task_analysis_queue" {
  count = var.analysis_queue_enabled ? 1 : 0
  name  = "${var.project_name}-analysis-sqs"
  role  = aws_iam_role.ecs_task.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = [
        "sqs:SendMessage",
        "sqs:ReceiveMessage",
        "sqs:DeleteMessage",
        "sqs:ChangeMessageVisibility",
        "sqs:GetQueueAttributes"
      ]
      Resource = [aws_sqs_queue.analysis[0].arn, aws_sqs_queue.analysis_dlq[0].arn]
    }]
  })
}

resource "aws_iam_role_policy" "ecs_execution_runtime_secret" {
  count = length(local.execution_secret_arns) == 0 ? 0 : 1
  name  = "${var.project_name}-runtime-secret"
  role  = aws_iam_role.ecs_task_execution.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["secretsmanager:GetSecretValue"]
      Resource = local.execution_secret_arns
    }]
  })
}

resource "aws_iam_role_policy" "ecs_task_ses" {
  name = "${var.project_name}-task-ses-policy"
  role = aws_iam_role.ecs_task.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "ReadSesQuota"
        Effect   = "Allow"
        Action   = ["ses:GetSendQuota", "ses:GetSuppressedDestination"]
        Resource = "*"
      },
      {
        Sid    = "SendJouftEmail"
        Effect = "Allow"
        Action = [
          "ses:SendEmail",
          "ses:SendRawEmail",
          "ses:SendTemplatedEmail"
        ]
        Resource = concat(
          ["arn:aws:ses:${var.ses_region}:${data.aws_caller_identity.current.account_id}:identity/${var.ses_identity}"],
          [for name in [
            "jouft-subscription-v1", "jouft-signup-welcome-v1", "jouft-shipping-label-v1",
            "jouft-offer-update-v1", "jouft-forgot-password-v1",
            "jouft-shipping-reminder-v1", "jouft-shipping-tracking-update-v1"
          ] : "arn:aws:ses:${var.ses_region}:${data.aws_caller_identity.current.account_id}:template/${name}"]
        )
      }
    ]
  })
}

resource "aws_ecs_cluster" "this" {
  name = "${var.project_name}-cluster"
}

resource "aws_lb" "api" {
  name               = substr("${var.project_name}-alb", 0, 32)
  internal           = false
  load_balancer_type = "application"
  security_groups    = [aws_security_group.alb.id]
  subnets            = aws_subnet.public[*].id
  idle_timeout       = 180
}

resource "aws_lb_target_group" "api" {
  name        = substr("${var.project_name}-tg", 0, 32)
  port        = 8000
  protocol    = "HTTP"
  target_type = "ip"
  vpc_id      = aws_vpc.this.id

  health_check {
    path = "/v1/health"
  }
}

resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.api.arn
  port              = 80
  protocol          = "HTTP"

  dynamic "default_action" {
    for_each = var.api_certificate_arn == "" ? [1] : []
    content {
      type             = "forward"
      target_group_arn = aws_lb_target_group.api.arn
    }
  }

  dynamic "default_action" {
    for_each = var.api_certificate_arn == "" ? [] : [1]
    content {
      type = "redirect"
      redirect {
        port        = "443"
        protocol    = "HTTPS"
        status_code = "HTTP_301"
      }
    }
  }
}

resource "aws_lb_listener" "https" {
  count             = var.api_certificate_arn == "" ? 0 : 1
  load_balancer_arn = aws_lb.api.arn
  port              = 443
  protocol          = "HTTPS"
  certificate_arn   = var.api_certificate_arn
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }
}

resource "aws_route53_record" "api" {
  count   = var.create_api_dns_record && var.route53_zone_id != "" && var.api_domain_name != "" ? 1 : 0
  zone_id = var.route53_zone_id
  name    = var.api_domain_name
  type    = "A"

  alias {
    name                   = aws_lb.api.dns_name
    zone_id                = aws_lb.api.zone_id
    evaluate_target_health = true
  }
}

resource "aws_ecs_task_definition" "api" {
  family                   = "${var.project_name}-api"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 1024
  memory                   = 2048
  execution_role_arn       = aws_iam_role.ecs_task_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn
  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode([
    {
      name         = "api"
      image        = var.container_image
      essential    = true
      portMappings = [{ containerPort = 8000, hostPort = 8000, protocol = "tcp" }]
      environment = concat([
        { name = "APP_ENV", value = var.app_env },
        { name = "VERSION", value = "0.1.0" },
        { name = "STORAGE_BACKEND", value = "s3" },
        { name = "S3_BUCKET", value = aws_s3_bucket.uploads.bucket },
        { name = "S3_REGION", value = var.aws_region },
        { name = "SQS_ANALYSIS_QUEUE_URL", value = var.analysis_queue_enabled ? aws_sqs_queue.analysis[0].url : "" },
        { name = "SHIPPING_REMINDER_ENABLED", value = tostring(!var.analysis_queue_enabled) },
        { name = "SHIPPING_REMINDER_POLL_SECONDS", value = "900" },
        { name = "IMAGE_STAGING_ENABLED", value = tostring(var.image_staging_enabled) },
        { name = "IMAGE_STAGING_PHOTOROOM_ENABLED", value = tostring(var.image_staging_photoroom_enabled) },
        { name = "PHOTOROOM_BACKGROUND_COLOR", value = var.photoroom_background_color },
        { name = "PHOTOROOM_OUTPUT_FORMAT", value = var.photoroom_output_format },
        { name = "PHOTOROOM_OUTPUT_SIZE", value = var.photoroom_output_size },
        { name = "SHIPPO_API_BASE_URL", value = var.shippo_api_base_url },
        { name = "SHIPPO_PARCEL_WEIGHT_OZ", value = tostring(var.shippo_parcel_weight_oz) },
        { name = "SHIPPO_FLAT_RATE_ENABLED", value = tostring(var.shippo_flat_rate_enabled) },
        { name = "SHIPPO_FLAT_RATE_AMOUNT", value = var.shippo_flat_rate_amount },
        { name = "SHIPPO_FLAT_RATE_CURRENCY", value = var.shippo_flat_rate_currency },
        { name = "SHIPPO_FLAT_RATE_MAX_WEIGHT_OZ", value = tostring(var.shippo_flat_rate_max_weight_oz) },
        { name = "SHIPPO_DEFAULT_CONTACT_EMAIL", value = var.shippo_default_contact_email },
        { name = "SHIPPO_DEFAULT_CONTACT_PHONE", value = var.shippo_default_contact_phone },
        { name = "EMAIL_PROVIDER", value = var.email_provider },
        { name = "DAILY_MATCH_FEED_ENABLED", value = tostring(var.daily_match_feed_enabled) },
        { name = "DAILY_MATCH_FEED_UTC_HOUR", value = tostring(var.daily_match_feed_utc_hour) },
        { name = "SES_REGION", value = var.ses_region },
        { name = "SES_FROM_EMAIL", value = var.ses_from_email },
        { name = "NOTIFICATION_FROM_EMAIL", value = var.notification_from_email },
        { name = "PUBLIC_APP_URL", value = var.public_app_url },
        { name = "PUBLIC_API_URL", value = var.public_api_url },
        { name = "CLERK_ENABLED", value = tostring(var.clerk_enabled) },
        { name = "CLERK_ISSUER", value = var.clerk_issuer },
        { name = "CLERK_JWKS_URL", value = var.clerk_jwks_url },
        { name = "CLERK_AUDIENCE", value = var.clerk_audience },
        { name = "CLERK_AUTHORIZED_PARTIES", value = var.clerk_authorized_parties },
        { name = "CORS_ALLOW_ORIGINS", value = var.cors_allow_origins },
        { name = "BRAND_ENABLE_GPT_VISION", value = tostring(var.brand_enable_gpt_vision) },
        { name = "GPT_ITEM_PROFILE_ENABLED", value = tostring(var.gpt_item_profile_enabled) },
        { name = "GPT_ITEM_PROFILE_PROVIDER_ORDER", value = var.gpt_item_profile_provider_order },
        { name = "GPT_ITEM_PROFILE_MODEL", value = var.gpt_item_profile_model },
        { name = "GPT_PRICING_MODEL_ROUTING_ENABLED", value = tostring(var.gpt_pricing_model_routing_enabled) },
        { name = "GPT_NEW_LISTING_PRICING_MODEL", value = var.gpt_new_listing_pricing_model },
        { name = "GPT_CONTROLLED_RESEARCH_ENABLED", value = "false" },
        { name = "GPT_ITEM_PROFILE_GEMINI_MODEL", value = var.gpt_item_profile_gemini_model },
        { name = "GPT_ITEM_PROFILE_TIMEOUT_S", value = tostring(var.gpt_item_profile_timeout_s) },
        { name = "LISTING_ANALYSIS_ATTEMPT_TIMEOUT_S", value = tostring(var.listing_analysis_attempt_timeout_s) },
        { name = "GPT_ITEM_PROFILE_MAX_IMAGES", value = tostring(var.gpt_item_profile_max_images) },
        { name = "GPT_ITEM_PROFILE_IMAGE_DETAIL", value = var.gpt_item_profile_image_detail },
        { name = "GPT_ITEM_PROFILE_REASONING_EFFORT", value = var.gpt_item_profile_reasoning_effort },
        { name = "GPT_ITEM_PROFILE_VERTEX_SEARCH_ENABLED", value = tostring(var.gpt_item_profile_vertex_search_enabled) },
        { name = "GPT_ITEM_PROFILE_VERTEX_SEARCH_PROJECT_ID", value = var.gpt_item_profile_vertex_search_project_id },
        { name = "GPT_ITEM_PROFILE_VERTEX_SEARCH_LOCATION", value = var.gpt_item_profile_vertex_search_location },
        { name = "GPT_ITEM_PROFILE_VERTEX_SEARCH_MODEL", value = var.gpt_item_profile_vertex_search_model },
        { name = "GPT_ITEM_PROFILE_VERTEX_SEARCH_DATASTORE", value = var.gpt_item_profile_vertex_search_datastore },
        { name = "GPT_ITEM_PROFILE_VERTEX_SEARCH_MAX_RESULTS", value = tostring(var.gpt_item_profile_vertex_search_max_results) },
        { name = "VALUATION_USE_FIRECRAWL", value = tostring(var.valuation_use_firecrawl) },
        { name = "VALUATION_ENABLED", value = tostring(var.valuation_enabled) },
        { name = "VALUATION_COMPS_ENABLED", value = tostring(var.valuation_comps_enabled) },
        { name = "VALUATION_PROVIDERS", value = var.valuation_providers },
        { name = "VALUATION_MIN_COMPS", value = tostring(var.valuation_min_comps) },
        { name = "VALUATION_MAX_COMPS", value = tostring(var.valuation_max_comps) },
        { name = "VALUATION_CURRENCY", value = var.valuation_currency },
        { name = "VALUATION_PROVIDER_TIMEOUT_S", value = tostring(var.valuation_provider_timeout_s) },
        { name = "VALUATION_PROVIDER_USER_AGENT", value = var.valuation_provider_user_agent },
        { name = "EBAY_APP_ID", value = var.ebay_app_id },
        { name = "BRAND_ACCEPT_SCORE", value = tostring(var.brand_accept_score) },
        { name = "BRAND_ACCEPT_SCORE_LOW", value = tostring(var.brand_accept_score_low) },
        { name = "BRAND_GAP_MIN", value = tostring(var.brand_gap_min) }
        ], var.app_env == "staging" && var.runtime_secret_arn != "" ? [] : [
        { name = "STRIPE_PUBLISHABLE_KEY", value = var.stripe_publishable_key }
        ], var.runtime_secret_arn == "" ? [for entry in [
          { name = "API_KEY", value = var.api_key },
          { name = "DATABASE_URL", value = "postgresql://${var.db_username}:${var.db_password}@${aws_db_instance.postgres.address}:5432/${var.db_name}" },
          { name = "OPENAI_API_KEY", value = var.openai_api_key },
          { name = "GEMINI_API_KEY", value = var.gemini_api_key },
          { name = "PHOTOROOM_API_KEY", value = var.photoroom_api_key },
          { name = "PLAIN_API_KEY", value = var.plain_api_key },
          { name = "PLAIN_WEBHOOK_SECRET", value = var.plain_webhook_secret },
          { name = "STRIPE_SECRET_KEY", value = var.stripe_secret_key },
          { name = "STRIPE_WEBHOOK_SECRET", value = var.stripe_webhook_secret },
          { name = "EXPO_PUSH_HEALTH_TOKEN", value = var.expo_push_health_token },
          { name = "GOOGLE_PLACES_API_KEY", value = var.google_places_api_key },
          { name = "SHIPPO_API_KEY", value = var.shippo_api_key },
          { name = "GPT_ITEM_PROFILE_VERTEX_SEARCH_ACCESS_TOKEN", value = var.gpt_item_profile_vertex_search_access_token },
          { name = "FIRECRAWL_API_KEY", value = var.firecrawl_api_key }
      ] : entry if var.ai_provider_secret_arn == "" || !contains(local.ai_provider_secret_keys, entry.name)] : [])
      secrets = concat(var.runtime_secret_arn == "" ? [] : [
        for name in [
          "API_KEY",
          "DATABASE_URL",
          "OPENAI_API_KEY",
          "GEMINI_API_KEY",
          "PHOTOROOM_API_KEY",
          "PLAIN_API_KEY",
          "PLAIN_WEBHOOK_SECRET",
          "STRIPE_SECRET_KEY",
          "STRIPE_WEBHOOK_SECRET",
          "EXPO_PUSH_HEALTH_TOKEN",
          "GOOGLE_PLACES_API_KEY",
          "SHIPPO_API_KEY",
          "GPT_ITEM_PROFILE_VERTEX_SEARCH_ACCESS_TOKEN",
          "FIRECRAWL_API_KEY"
        ] : { name = name, valueFrom = "${var.runtime_secret_arn}:${name}::" } if var.ai_provider_secret_arn == "" || !contains(local.ai_provider_secret_keys, name)
        ], var.ai_provider_secret_arn == "" ? [] : [
        for name in local.ai_provider_secret_keys : { name = name, valueFrom = "${var.ai_provider_secret_arn}:${name}::" }
        ], var.app_env == "staging" && var.runtime_secret_arn != "" ? [
        { name = "STRIPE_PUBLISHABLE_KEY", valueFrom = "${var.runtime_secret_arn}:STRIPE_PUBLISHABLE_KEY::" }
      ] : [])
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = local.cloudwatch_log_group_name
          awslogs-region        = var.aws_region
          awslogs-stream-prefix = "ecs"
        }
      }
    }
  ])
}

resource "aws_ecs_service" "api" {
  name                              = "${var.project_name}-api"
  cluster                           = aws_ecs_cluster.this.id
  task_definition                   = aws_ecs_task_definition.api.arn
  desired_count                     = var.ecs_api_desired_count
  launch_type                       = "FARGATE"
  health_check_grace_period_seconds = 180

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    # Cheaper MVP option: run Fargate tasks in public subnets (ALB still fronts traffic).
    # This avoids NAT Gateway hourly cost while preserving private RDS subnets.
    subnets          = aws_subnet.public[*].id
    security_groups  = [aws_security_group.ecs.id]
    assign_public_ip = true
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.api.arn
    container_name   = "api"
    container_port   = 8000
  }

  depends_on = [aws_lb_listener.http]
}

resource "aws_ecs_task_definition" "analysis_worker" {
  count                    = var.analysis_queue_enabled ? 1 : 0
  family                   = "${var.project_name}-analysis-worker"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 1024
  memory                   = 2048
  execution_role_arn       = aws_iam_role.ecs_task_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode([
    merge(jsondecode(aws_ecs_task_definition.api.container_definitions)[0], {
      name         = "analysis-worker"
      command      = ["python", "-m", "app.analysis_worker"]
      portMappings = []
      environment = [
        for entry in jsondecode(aws_ecs_task_definition.api.container_definitions)[0].environment :
        entry.name == "SHIPPING_REMINDER_ENABLED" ? merge(entry, { value = "true" }) : entry
      ]
    })
  ])
}

resource "aws_ecs_service" "analysis_worker" {
  count           = var.analysis_queue_enabled ? 1 : 0
  name            = "${var.project_name}-analysis-worker"
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.analysis_worker[0].arn
  desired_count   = var.analysis_worker_desired_count
  launch_type     = "FARGATE"

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = aws_subnet.public[*].id
    security_groups  = [aws_security_group.ecs.id]
    assign_public_ip = true
  }
}

resource "aws_appautoscaling_target" "analysis_worker" {
  count              = var.analysis_queue_enabled && var.analysis_worker_autoscaling_enabled ? 1 : 0
  max_capacity       = var.analysis_worker_max_count
  min_capacity       = var.analysis_worker_min_count
  resource_id        = "service/${aws_ecs_cluster.this.name}/${aws_ecs_service.analysis_worker[0].name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
}

resource "aws_appautoscaling_policy" "analysis_worker_queue_depth" {
  count              = var.analysis_queue_enabled && var.analysis_worker_autoscaling_enabled ? 1 : 0
  name               = "${var.project_name}-analysis-worker-queue-depth"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.analysis_worker[0].resource_id
  scalable_dimension = aws_appautoscaling_target.analysis_worker[0].scalable_dimension
  service_namespace  = aws_appautoscaling_target.analysis_worker[0].service_namespace

  target_tracking_scaling_policy_configuration {
    target_value       = var.analysis_worker_queue_depth_target
    scale_out_cooldown = 30
    scale_in_cooldown  = 300

    customized_metric_specification {
      metric_name = "ApproximateNumberOfMessagesVisible"
      namespace   = "AWS/SQS"
      statistic   = "Average"

      dimensions {
        name  = "QueueName"
        value = aws_sqs_queue.analysis[0].name
      }
    }
  }
}

resource "aws_appautoscaling_policy" "analysis_worker_oldest_message_age" {
  count              = var.analysis_queue_enabled && var.analysis_worker_autoscaling_enabled ? 1 : 0
  name               = "${var.project_name}-analysis-worker-oldest-age"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.analysis_worker[0].resource_id
  scalable_dimension = aws_appautoscaling_target.analysis_worker[0].scalable_dimension
  service_namespace  = aws_appautoscaling_target.analysis_worker[0].service_namespace

  target_tracking_scaling_policy_configuration {
    target_value       = var.analysis_worker_oldest_age_target_s
    scale_out_cooldown = 30
    scale_in_cooldown  = 300

    customized_metric_specification {
      metric_name = "ApproximateAgeOfOldestMessage"
      namespace   = "AWS/SQS"
      statistic   = "Maximum"

      dimensions {
        name  = "QueueName"
        value = aws_sqs_queue.analysis[0].name
      }
    }
  }
}

resource "aws_appautoscaling_target" "api" {
  count              = var.ecs_api_autoscaling_enabled ? 1 : 0
  max_capacity       = var.ecs_api_max_count
  min_capacity       = var.ecs_api_min_count
  resource_id        = "service/${aws_ecs_cluster.this.name}/${aws_ecs_service.api.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
}

resource "aws_appautoscaling_policy" "api_cpu" {
  count              = var.ecs_api_autoscaling_enabled ? 1 : 0
  name               = "${var.project_name}-api-cpu-${var.ecs_api_cpu_target}"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.api[0].resource_id
  scalable_dimension = aws_appautoscaling_target.api[0].scalable_dimension
  service_namespace  = aws_appautoscaling_target.api[0].service_namespace

  target_tracking_scaling_policy_configuration {
    target_value       = var.ecs_api_cpu_target
    scale_out_cooldown = 60
    scale_in_cooldown  = 300
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
  }
}

resource "aws_appautoscaling_policy" "api_memory" {
  count              = var.ecs_api_autoscaling_enabled ? 1 : 0
  name               = "${var.project_name}-api-memory-${var.ecs_api_memory_target}"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.api[0].resource_id
  scalable_dimension = aws_appautoscaling_target.api[0].scalable_dimension
  service_namespace  = aws_appautoscaling_target.api[0].service_namespace

  target_tracking_scaling_policy_configuration {
    target_value       = var.ecs_api_memory_target
    scale_out_cooldown = 60
    scale_in_cooldown  = 300
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageMemoryUtilization"
    }
  }
}
