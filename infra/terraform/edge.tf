# Private ALB reachable via CloudFront VPC origin. Tasks use direct outbound
# Internet access with no inbound public security group rules.
resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id
}
resource "aws_route_table" "outbound" {
  vpc_id = aws_vpc.main.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }
}
resource "aws_route_table_association" "outbound" {
  count          = length(local.azs)
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.outbound.id
}
resource "aws_security_group" "edge" {
  vpc_id = aws_vpc.main.id
  ingress {
    protocol    = "tcp"
    from_port   = 80
    to_port     = 80
    cidr_blocks = [var.vpc_cidr]
  }
  egress {
    protocol        = "tcp"
    from_port       = 3000
    to_port         = 3000
    security_groups = [aws_security_group.app.id]
  }
}
resource "aws_vpc_security_group_ingress_rule" "web" {
  security_group_id            = aws_security_group.app.id
  referenced_security_group_id = aws_security_group.edge.id
  ip_protocol                  = "tcp"
  from_port                    = 3000
  to_port                      = 3000
}
resource "aws_lb" "app" {
  name                       = local.name
  internal                   = true
  security_groups            = [aws_security_group.edge.id]
  subnets                    = aws_subnet.private[*].id
  drop_invalid_header_fields = true
}
resource "aws_lb_target_group" "web" {
  name                 = local.name
  vpc_id               = aws_vpc.main.id
  target_type          = "ip"
  port                 = 3000
  protocol             = "HTTP"
  deregistration_delay = 30
  health_check {
    path              = "/ready"
    healthy_threshold = 2
    interval          = 20
    timeout           = 8
  }
}
resource "aws_lb_listener" "web" {
  load_balancer_arn = aws_lb.app.arn
  protocol          = "HTTP"
  port              = 80
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.web.arn
  }
}
resource "aws_cloudfront_vpc_origin" "alb" {
  depends_on = [aws_internet_gateway.main, aws_lb_listener.web]
  vpc_origin_endpoint_config {
    name                   = local.name
    arn                    = aws_lb.app.arn
    http_port              = 80
    https_port             = 443
    origin_protocol_policy = "http-only"
    origin_ssl_protocols {
      items    = ["TLSv1.2"]
      quantity = 1
    }
  }
}
data "aws_cloudfront_cache_policy" "disabled" {
  name = "Managed-CachingDisabled"
}
data "aws_cloudfront_origin_request_policy" "viewer" {
  name = "Managed-AllViewer"
}
resource "aws_cloudfront_distribution" "app" {
  enabled = true
  origin {
    domain_name = aws_lb.app.dns_name
    origin_id   = "private"
    vpc_origin_config {
      vpc_origin_id = aws_cloudfront_vpc_origin.alb.id
    }
  }
  default_cache_behavior {
    target_origin_id         = "private"
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.viewer.id
  }
  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }
  viewer_certificate {
    cloudfront_default_certificate = true
  }
}
output "app_url" {
  value = "https://${aws_cloudfront_distribution.app.domain_name}"
}
