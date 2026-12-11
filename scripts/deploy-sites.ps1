param(
  [string]$OutputDir = '',
  [switch]$Index,
  [switch]$Zip
)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

$configPath = Join-Path (Get-Location) 'sites.config.json'
$config = @{ outputDir = 'dist/site'; indexPage = $false }
if (Test-Path $configPath) {
  $config = Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
}

if (-not $OutputDir) {
  $OutputDir = [string]$config.outputDir
}
if (-not $OutputDir) {
  $OutputDir = 'dist/site'
}

$ordersRoot = Join-Path (Get-Location) 'orders'
if (-not (Test-Path $ordersRoot)) {
  Write-Host 'No orders directory. Publish an order first.'
  exit 1
}

$orders = Get-ChildItem -LiteralPath $ordersRoot -Directory |
  Where-Object { Test-Path (Join-Path $_.FullName 'index.html') } |
  Sort-Object Name

if (-not $orders) {
  Write-Host 'No published orders found in orders/.'
  exit 1
}

$siteRoot = Join-Path (Get-Location) $OutputDir
New-Item -ItemType Directory -Force -Path $siteRoot | Out-Null

$rows = @()
foreach ($order in $orders) {
  $slug = $order.Name
  if ($slug -notmatch '^[a-z0-9][a-z0-9-]*$') {
    Write-Warning "Skip invalid slug: $slug"
    continue
  }

  $destDir = Join-Path $siteRoot ('g\' + $slug)
  New-Item -ItemType Directory -Force -Path $destDir | Out-Null
  Copy-Item -LiteralPath (Join-Path $order.FullName 'index.html') -Destination (Join-Path $destDir 'index.html') -Force

  $title = $slug
  $metaPath = Join-Path $order.FullName 'meta.json'
  if (Test-Path $metaPath) {
    try {
      $meta = Get-Content -LiteralPath $metaPath -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($meta.title) { $title = [string]$meta.title }
    } catch {
      Write-Warning "Bad meta.json for $slug"
    }
  }
  $rows += [pscustomobject]@{ Slug = $slug; Title = $title }
}

$nojekyll = Join-Path $siteRoot '.nojekyll'
if (-not (Test-Path $nojekyll)) {
  New-Item -ItemType File -Path $nojekyll | Out-Null
}

$enableIndex = [bool]$Index
if ($null -ne $config.indexPage) {
  $enableIndex = $enableIndex -or [bool]$config.indexPage
}

if ($enableIndex) {
  $escaped = $rows | ForEach-Object {
    $t = [string]$_.Title
    $t = $t.Replace('&', '&amp;').Replace('<', '&lt;').Replace('>', '&gt;').Replace('"', '&quot;')
    '<li><a href="./g/' + $_.Slug + '/">' + $t + '</a><span>' + $_.Slug + '</span></li>'
  }
  $html = @'
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Gift Index</title>
  <style>
    body{margin:0;min-height:100vh;background:#050b14;color:#f4ead7;font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
    main{max-width:560px;margin:0 auto;padding:56px 24px}
    h1{font-size:22px;font-weight:600;letter-spacing:.08em}
    ul{list-style:none;margin:28px 0 0;padding:0}
    li{display:flex;justify-content:space-between;gap:16px;padding:14px 0;border-bottom:1px solid rgba(244,234,215,.12)}
    a{color:#e8c987;text-decoration:none}
    span{color:rgba(244,234,215,.4);font-size:12px}
  </style>
</head>
<body>
  <main>
    <h1>Gift Index</h1>
    <ul>
'@
  $html += ($escaped -join "`n")
  $html += @'

    </ul>
  </main>
</body>
</html>
'@
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  [IO.File]::WriteAllText((Join-Path $siteRoot 'index.html'), $html, $utf8)
}

if ($Zip) {
  $zipPath = Join-Path (Get-Location) 'dist/site.zip'
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $zipPath) | Out-Null
  if (Test-Path $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
  Compress-Archive -Path (Join-Path $siteRoot '*') -DestinationPath $zipPath -Force
  Write-Host "Zip: $zipPath"
}

Write-Host ''
Write-Host ("Site built: " + $siteRoot)
Write-Host ("Orders: " + $rows.Count)
foreach ($row in $rows) { Write-Host ("  /g/" + $row.Slug + "/") }
Write-Host ''
Write-Host 'Next: upload dist/site (or dist/site.zip) to EdgeOne Pages / Cloudflare Pages.'
if (Test-Path (Join-Path $siteRoot '.git')) {
  Write-Host 'This folder is a git repo. Commit and push it manually.'
}
