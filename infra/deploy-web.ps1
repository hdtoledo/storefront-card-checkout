# Despliega el front: compila, genera config.js para este entorno y sube a S3 (+ invalida CloudFront).
#   .\infra\deploy-web.ps1
# Lee de .env solo valores PÚBLICOS (URL y llave pública de la pasarela); nunca la llave privada.
$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot -Parent
$region = 'us-east-2'
$aws = (Get-Command aws -ErrorAction SilentlyContinue)?.Source ?? "$env:LOCALAPPDATA\Programs\Amazon\AWSCLIV2\aws.exe"

Push-Location $PSScriptRoot
$out = terraform output -json | ConvertFrom-Json
Pop-Location
$url = $out.url.value
$bucket = $out.web_bucket.value
$distribution = $out.cloudfront_distribution_id.value

$dotenv = @{}
Get-Content "$root\.env" | ForEach-Object { if ($_ -match '^\s*([A-Z_]+)=(.*)$') { $dotenv[$Matches[1]] = $Matches[2] } }
foreach ($key in 'PAYMENT_API_URL', 'PAYMENT_PUBLIC_KEY') { if (-not $dotenv[$key]) { throw "Falta $key en .env" } }
if ($dotenv['PAYMENT_PUBLIC_KEY'] -notmatch '^pub_') { throw 'PAYMENT_PUBLIC_KEY no es una llave pública (pub_...)' }

Write-Host '==> Compilando el front'
Push-Location $root
npm run build -w apps/web
Pop-Location
$dist = "$root\apps\web\dist"

# Configuración de ejecución: JSON serializado (sin interpolar cadenas dentro de JS).
$config = @{
  apiUrl           = "$url/api/v1"
  paymentApiUrl    = $dotenv['PAYMENT_API_URL']
  paymentPublicKey = $dotenv['PAYMENT_PUBLIC_KEY']
} | ConvertTo-Json -Compress
Set-Content -Path "$dist\config.js" -Value "window.__APP_CONFIG__ = $config;" -Encoding utf8 -NoNewline

Write-Host '==> Subiendo a S3'
# Assets con hash en el nombre: caché de un año. Imágenes y demás: un día. index.html y config.js: nunca.
& $aws s3 sync "$dist\assets" "s3://$bucket/assets" --region $region --delete --cache-control 'public,max-age=31536000,immutable' --only-show-errors
& $aws s3 sync $dist "s3://$bucket" --region $region --delete --exclude 'assets/*' --exclude 'index.html' --exclude 'config.js' --cache-control 'public,max-age=86400' --only-show-errors
& $aws s3 cp "$dist\index.html" "s3://$bucket/index.html" --region $region --cache-control 'no-cache' --content-type 'text/html; charset=utf-8' --only-show-errors
& $aws s3 cp "$dist\config.js" "s3://$bucket/config.js" --region $region --cache-control 'no-cache' --content-type 'application/javascript; charset=utf-8' --only-show-errors

Write-Host '==> Invalidando CloudFront'
& $aws cloudfront create-invalidation --distribution-id $distribution --paths '/index.html' '/' --query 'Invalidation.Id' --output text | Out-Null
Write-Host "==> Listo: $url"
