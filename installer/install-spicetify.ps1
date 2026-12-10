$ErrorActionPreference = 'Stop'
$extensionName = 'spotiSyncBridge.js'
$source = Join-Path $PSScriptRoot $extensionName
if (-not (Test-Path $source)) { throw "Extensão não encontrada: $source" }

$spicetify = Get-Command spicetify -ErrorAction SilentlyContinue
$configCandidates = @(
  (Join-Path $env:APPDATA 'spicetify\config-xpui.ini'),
  (Join-Path $env:LOCALAPPDATA 'spicetify\config-xpui.ini')
)
$configPath = $configCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $configPath) {
  Write-Output 'Spicetify não encontrado/configurado. A extensão foi mantida no pacote; execute novamente a instalação depois de configurar o Spicetify.'
  exit 0
}

$root = Split-Path $configPath -Parent
$extensionsDir = Join-Path $root 'Extensions'
New-Item -ItemType Directory -Force -Path $extensionsDir | Out-Null
$target = Join-Path $extensionsDir $extensionName
if (Test-Path $target) {
  $backup = "$target.backup-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
  Copy-Item $target $backup -Force
}
Copy-Item $source $target -Force

# Update only the extension list, preserving every unrelated Spicetify setting.
$config = Get-Content $configPath -Raw
$pattern = '(?im)^(\s*extensions\s*=\s*)(.*)$'
if ([regex]::IsMatch($config, $pattern)) {
  $match = [regex]::Match($config, $pattern)
  $current = $match.Groups[2].Value.Trim()
  $items = @($current -split '[|,]' | ForEach-Object { $_.Trim() } | Where-Object { $_ -and $_ -notin @('videoLyricsBridge.js', $extensionName) })
  $items += $extensionName
  $replacement = $match.Groups[1].Value + ($items -join '|')
  $config = [regex]::Replace($config, $pattern, [System.Text.RegularExpressions.MatchEvaluator]{ param($m) $replacement }, 1)
} else {
  if ($config -notmatch '(?im)^\[AdditionalOptions\]') { $config += "`r`n[AdditionalOptions]`r`n" }
  $config = [regex]::Replace($config, '(?im)(^\[AdditionalOptions\]\s*\r?\n)', ('$1extensions = ' + $extensionName + "`r`n"), 1)
}
Set-Content -Path $configPath -Value $config -Encoding UTF8

if ($spicetify) {
  & $spicetify.Source apply
  if ($LASTEXITCODE -ne 0) { Write-Warning 'A extensão foi copiada, mas o Spicetify não conseguiu aplicar as alterações. Execute: spicetify apply' }
} else {
  Write-Warning 'Extensão copiada. O comando spicetify não está no PATH; execute spicetify apply manualmente.'
}
Write-Output 'SpotiSync Bridge instalada.'
