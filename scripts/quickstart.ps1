# 交互式配置 Claude Code 环境变量（Windows PowerShell）
# 用法：powershell -ExecutionPolicy Bypass -File scripts/quickstart.ps1 [-Persist]
param([switch]$Persist)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$sitesFile = Join-Path $root 'data\sites.json'
$refsFile = Join-Path $root 'data\referrals.json'
$liveFile = Join-Path $root 'data\live.json'

if (-not (Test-Path $sitesFile)) { throw "找不到 $sitesFile" }

$refs = if (Test-Path $refsFile) { (Get-Content $refsFile -Raw -Encoding UTF8 | ConvertFrom-Json).sites } else { $null }
$sites = @((Get-Content $sitesFile -Raw -Encoding UTF8 | ConvertFrom-Json).sites | Where-Object {
  $r = if ($refs) { $refs.($_.id) } else { $null }
  $enabled = if ($r -and $null -ne $r.enabled) { [bool]$r.enabled } else { $true }
  $enabled -and $_.endpoints.anthropic -and -not $_.archived
})
$live = if (Test-Path $liveFile) { (Get-Content $liveFile -Raw -Encoding UTF8 | ConvertFrom-Json).sites } else { @() }

Write-Host "`n可选 Claude Code 直连站点：" -ForegroundColor Cyan
for ($i = 0; $i -lt $sites.Count; $i++) {
  $reason = if ($sites[$i].recommendReason) { $sites[$i].recommendReason } else { $sites[$i].subtitle }
  Write-Host ("  {0}) {1} — {2}" -f ($i + 1), $sites[$i].name, $reason)
}

$idx = Read-Host "`n选择站点编号 [1]"
if ([string]::IsNullOrWhiteSpace($idx)) { $idx = '1' }
$n = 0
if (-not [int]::TryParse($idx.Trim(), [ref]$n) -or $n -lt 1 -or $n -gt $sites.Count) { throw '编号无效' }
$site = $sites[$n - 1]
$ref = if ($refs) { $refs.($site.id) } else { $null }
$signupUrl = if ($ref -and $ref.signupUrl) { $ref.signupUrl } else { $site.signupUrl }
$inviteCode = if ($ref -and $ref.inviteCode) { $ref.inviteCode } else { $site.inviteCode }

$snap = $live | Where-Object { $_.id -eq $site.id }
$model = if ($snap -and $snap.defaults -and $snap.defaults.claude) { $snap.defaults.claude } else { 'claude-sonnet-4-5' }

Write-Host "`n站点：$($site.name)" -ForegroundColor Green
Write-Host "推荐注册领额度：$signupUrl" -ForegroundColor Yellow
if ($inviteCode) { Write-Host "注册必填邀请码：$inviteCode" -ForegroundColor Yellow }

$secure = Read-Host "`n粘贴该站后台创建的 API Key" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim() }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
if ([string]::IsNullOrWhiteSpace($key)) { throw 'Key 不能为空' }

$inputModel = Read-Host "模型名 [$model]"
if (-not [string]::IsNullOrWhiteSpace($inputModel)) { $model = $inputModel.Trim() }

$base = $site.endpoints.anthropic
$env:ANTHROPIC_BASE_URL = $base
$env:ANTHROPIC_AUTH_TOKEN = $key
$env:ANTHROPIC_MODEL = $model

Write-Host "`n当前会话已设置：" -ForegroundColor Cyan
Write-Host "  ANTHROPIC_BASE_URL   = $base"
Write-Host "  ANTHROPIC_MODEL      = $model"
Write-Host "  ANTHROPIC_AUTH_TOKEN = (已设置)"

if ($Persist) {
  [Environment]::SetEnvironmentVariable('ANTHROPIC_BASE_URL', $base, 'User')
  [Environment]::SetEnvironmentVariable('ANTHROPIC_AUTH_TOKEN', $key, 'User')
  [Environment]::SetEnvironmentVariable('ANTHROPIC_MODEL', $model, 'User')
  Write-Host "`n已写入用户级环境变量。" -ForegroundColor Green
} else {
  Write-Host "`n仅当前会话生效；如需永久保存请加 -Persist 参数重跑。" -ForegroundColor DarkGray
}

Write-Host "`n下一步：claude"
