# Crea un proyecto en GitLab.com y hace push de la rama actual.
# Requiere Personal Access Token con scope: api, write_repository
#
# Uso:
#   $env:GITLAB_TOKEN = "glpat-..."
#   $env:GITLAB_NAMESPACE = "slima2"   # usuario o grupo
#   .\scripts\gitlab-create-and-push.ps1
#   .\scripts\gitlab-create-and-push.ps1 -ProjectName "openwork-local-lafabril" -Branch "feat/localhost-independent-lafabril"

param(
  [string]$ProjectName = "openwork-local-lafabril",
  [string]$GitLabHost = "gitlab.com",
  [string]$Namespace = $env:GITLAB_NAMESPACE,
  [string]$Token = $env:GITLAB_TOKEN,
  [string]$Branch = "",
  [switch]$SkipCreate
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")

if (-not $Token) {
  Write-Host "ERROR: Define GITLAB_TOKEN (PAT con api + write_repository)." -ForegroundColor Red
  Write-Host "  GitLab -> Settings -> Access Tokens -> Create"
  exit 1
}

if (-not $Namespace) {
  $user = Invoke-RestMethod -Uri "https://$GitLabHost/api/v4/user" -Headers @{ "PRIVATE-TOKEN" = $Token }
  $Namespace = $user.username
  Write-Host "Namespace detectado: $Namespace"
}

$projectPath = "$Namespace/$ProjectName"
$remoteUrl = "https://oauth2:$Token@$GitLabHost/$projectPath.git"

if (-not $SkipCreate) {
  $body = @{
    name = $ProjectName
    path = $ProjectName
    visibility = "private"
    initialize_with_readme = $false
  }
  try {
    $created = Invoke-RestMethod -Method Post -Uri "https://$GitLabHost/api/v4/projects" `
      -Headers @{ "PRIVATE-TOKEN" = $Token } -Body $body
    Write-Host "Proyecto creado: $($created.web_url)"
  } catch {
    if ($_.Exception.Message -match "has already been taken") {
      Write-Host "Proyecto ya existe, continuando con push..."
    } else {
      throw
    }
  }
}

Push-Location $repoRoot
try {
  if (-not $Branch) {
    $Branch = (git branch --show-current).Trim()
  }

  git remote remove gitlab 2>$null
  git remote add gitlab $remoteUrl

  Write-Host "Push rama $Branch -> gitlab main ..."
  git push -u gitlab "${Branch}:main" --force-with-lease

  Write-Host ""
  Write-Host "Listo: https://$GitLabHost/$projectPath" -ForegroundColor Green
} finally {
  Pop-Location
}
