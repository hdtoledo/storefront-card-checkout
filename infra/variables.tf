variable "region" {
  description = "Región de AWS."
  type        = string
  default     = "us-east-2"
}

variable "project" {
  description = "Prefijo de los recursos."
  type        = string
  default     = "storefront"
}

# --- Pasarela de pagos (sandbox) ---
variable "payment_api_url" {
  description = "URL base de la API de la pasarela (https)."
  type        = string
}

variable "payment_public_key" {
  description = "Llave pública (solo tokeniza tarjetas)."
  type        = string
}

variable "payment_private_key" {
  description = "Llave privada: solo en el backend, vía SSM SecureString."
  type        = string
  sensitive   = true
}

variable "payment_events_secret" {
  type      = string
  sensitive = true
}

variable "payment_integrity_secret" {
  type      = string
  sensitive = true
}

# --- Reglas de negocio ---
variable "base_fee_cop" {
  type    = number
  default = 3000
}

variable "delivery_fee_cop" {
  type    = number
  default = 8000
}
