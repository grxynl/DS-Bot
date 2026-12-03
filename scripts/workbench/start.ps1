param([switch]$PrepareOnly)
$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$originalPath = $env:PATH
try {
  # A local runtime avoids changing the CLI used by other projects.
  $localCodex = Join-Path $repoRoot '.local-tools/codex-runtime/node_modules/.bin'
  if (Test-Path -LiteralPath (Join-Path $localCodex 'codex.cmd')) { $env:PATH = "$localCodex;$env:PATH" }
  & (Join-Path $repoRoot 'start.ps1') -PrepareOnly:$PrepareOnly
} finally { $env:PATH = $originalPath }
