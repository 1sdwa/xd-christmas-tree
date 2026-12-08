param(
  [Parameter(Mandatory = $true)]
  [string]$RepoUrl
)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

if (-not (Test-Path '.git')) {
  git init -b main | Out-Null
}

git add -A
$staged = git diff --cached --name-only
if ($staged) {
  git -c user.name='Codex' -c user.email='codex@local' commit -m 'Christmas tree gift for Xiaodeng' | Out-Null
}

$existing = git remote get-url origin 2>$null
if ($existing) {
  git remote set-url origin $RepoUrl
} else {
  git remote add origin $RepoUrl
}

git push -u origin main

Write-Host ''
Write-Host '推送完成。最后一步：'
Write-Host 'GitHub 仓库 → Settings → Pages → Deploy from a branch → main / (root) → Save'
Write-Host ''
