# Despliega la API: construye y sube las imágenes, migra la base y reinicia el servicio.
#   .\infra\deploy-api.ps1          # build + push + migraciones + redeploy
#   .\infra\deploy-api.ps1 -Seed    # además carga el catálogo (solo la primera vez)
param([switch]$Seed)
$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot -Parent
$region = 'us-east-2'
$aws = (Get-Command aws -ErrorAction SilentlyContinue)?.Source ?? "$env:LOCALAPPDATA\Programs\Amazon\AWSCLIV2\aws.exe"

Push-Location $PSScriptRoot
$out = terraform output -json | ConvertFrom-Json
Pop-Location

$repo = $out.ecr_repository_url.value
$cluster = $out.ecs_cluster.value
$service = $out.ecs_service.value
$registry = $repo.Split('/')[0]

Write-Host '==> Login en ECR'
& $aws ecr get-login-password --region $region | docker login --username AWS --password-stdin $registry

Write-Host '==> Construyendo imágenes (runtime y tools)'
docker build -f "$root\apps\api\Dockerfile" --target runtime -t "${repo}:latest" $root
docker build -f "$root\apps\api\Dockerfile" --target tools -t "${repo}:tools" $root

Write-Host '==> Subiendo imágenes'
docker push "${repo}:latest"
docker push "${repo}:tools"

$network = "awsvpcConfiguration={subnets=[$($out.subnet_ids.value -join ',')],securityGroups=[$($out.api_security_group_id.value)],assignPublicIp=ENABLED}"

function Invoke-ToolsTask([string]$label, [string]$overridesJson) {
  Write-Host "==> Tarea puntual: $label"
  $args = @('ecs', 'run-task', '--region', $region, '--cluster', $cluster, '--task-definition', 'storefront-tools',
    '--launch-type', 'FARGATE', '--network-configuration', $network, '--query', 'tasks[0].taskArn', '--output', 'text')
  if ($overridesJson) {
    $file = New-TemporaryFile
    Set-Content -Path $file -Value $overridesJson -Encoding utf8
    $args += @('--overrides', "file://$($file.FullName)")
  }
  $task = & $aws @args
  & $aws ecs wait tasks-stopped --region $region --cluster $cluster --tasks $task
  $exit = & $aws ecs describe-tasks --region $region --cluster $cluster --tasks $task --query 'tasks[0].containers[0].exitCode' --output text
  if ($exit -ne '0') { throw "La tarea '$label' terminó con código $exit (revisa CloudWatch: /ecs/storefront-api, prefijo tools)" }
}

Invoke-ToolsTask 'migraciones' $null
if ($Seed) {
  Invoke-ToolsTask 'seed' '{"containerOverrides":[{"name":"tools","command":["npx","prisma","db","seed"]}]}'
}

Write-Host '==> Reiniciando el servicio'
& $aws ecs update-service --region $region --cluster $cluster --service $service --force-new-deployment --query 'service.serviceName' --output text
& $aws ecs wait services-stable --region $region --cluster $cluster --services $service
Write-Host "==> Listo: $($out.url.value)/api/v1/health"
