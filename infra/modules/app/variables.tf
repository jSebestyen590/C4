variable "project" {
  type    = string
  default = "c4"
}

variable "env" {
  type        = string
  description = "Environment name (dev or prod)."
}

variable "domain_name" {
  type        = string
  default     = null
  description = "Custom hostname for the app (e.g. www.c4-leipzig.de). null = use the *.cloudfront.net URL."
}

variable "lambda_source_dir" {
  type        = string
  description = "Directory containing the bundled Lambda (index.mjs)."
}


variable "groups" {
  type    = list(string)
  default = ["admin"]
}

variable "allow_localhost_callback" {
  type        = bool
  default     = false
  description = "Allow http://localhost:5173-5182 as OAuth callback and CORS origin (dev only)."
}

variable "username_case_sensitive" {
  type        = bool
  default     = true
  description = "Whether Cognito sign-in (username, email) is case sensitive. Changing it replaces the user pool."
}

variable "deletion_protection" {
  type    = bool
  default = false
}

variable "budget_email" {
  type = string
}

variable "budget_limit_usd" {
  type    = number
  default = 20
}

variable "push_job_rate" {
  type        = string
  default     = "rate(5 minutes)"
  description = "How often EventBridge Scheduler runs the notification job (reminders, missing Dienste)."
}

variable "mail_job_rate" {
  type        = string
  default     = "rate(2 minutes)"
  description = "How often EventBridge Scheduler runs the Party-Mail job (fetching new mails)."
}

variable "rechnungsmail_job_rate" {
  type        = string
  default     = "rate(5 minutes)"
  description = "How often EventBridge Scheduler runs the Rechnungs-Mail job (fetching mails of the invoice mailbox); cron expressions run in Europe/Berlin time."
}

variable "sumup_job_rate" {
  type        = string
  default     = "rate(1 hour)"
  description = "How often EventBridge Scheduler runs the SumUp job (fetching card transactions and payouts)."
}

variable "finanzarchiv_retention_mode" {
  type        = string
  default     = "GOVERNANCE"
  description = "Object Lock default retention mode of the Finanzarchiv bucket (COMPLIANCE in prod)."
}

variable "finanzarchiv_retention_days" {
  type        = number
  default     = 1
  description = "Object Lock default retention of the Finanzarchiv bucket in days (3650 = 10 years in prod)."
}

variable "cloudtrail_verwaltungsereignisse" {
  type        = bool
  default     = false
  description = "Log management events (write) in the CloudTrail trail. Only prod: dev and prod share the account and only the first trail with management events is free."
}

variable "ses_identity_arn" {
  type        = string
  description = "ARN of the SES identity (infra/bootstrap) the Cognito pool sends mail with (invitation, email codes)."
}
