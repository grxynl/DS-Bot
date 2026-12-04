$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$statusFile = Join-Path $repoRoot '.ds-bot-local/shell/background-host.json'
if (Test-Path -LiteralPath $statusFile) {
    $status = Get-Content -LiteralPath $statusFile -Raw | ConvertFrom-Json
    $existing = Get-CimInstance Win32_Process -Filter "ProcessId=$([int]$status.pid)" -ErrorAction SilentlyContinue
    if ($existing -and $existing.CommandLine.Replace('\', '/') -like '*workbench/background-host.mjs*') { Write-Output 'Windows team is already running.'; return }
}
$launcher = Join-Path $repoRoot 'scripts/workbench/background-host.mjs'
Start-Process -FilePath (Get-Command node -ErrorAction Stop).Source -ArgumentList @('"' + $launcher + '"') -WorkingDirectory $repoRoot -WindowStyle Hidden | Out-Null
Write-Output 'Windows team started in the background.'
