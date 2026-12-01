$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
# Explorer can have a different PATH from the development terminal.
$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
$nodePath = if ($nodeCommand) { $nodeCommand.Source } else { $null }
if (-not $nodePath) {
  $candidates = @(
    (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe'),
    (Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe')
  )
  $nodePath = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
}
if (-not $nodePath) { throw 'Node.js не найден. Установите Node.js 24 LTS и повторите запуск.' }
# Set PATH only for this launcher and its child processes; Windows settings stay unchanged.
$env:PATH = (Split-Path -Parent $nodePath) + ';' + $env:PATH
$npmCommand = Get-Command npm.cmd -ErrorAction SilentlyContinue
$npmLocal = Join-Path $PSScriptRoot '.tools\package\bin\npm-cli.js'
function Invoke-ShiftlyNpm([string[]]$Arguments) {
  if ($npmCommand) { & $npmCommand.Source @Arguments }
  elseif (Test-Path -LiteralPath $npmLocal) { & node $npmLocal @Arguments }
  else { throw 'npm не найден. Установите стандартный Node.js 24 LTS.' }
  if ($LASTEXITCODE -ne 0) { throw 'Команда npm завершилась с ошибкой.' }
}
if (-not (Test-Path -LiteralPath 'node_modules')) { Invoke-ShiftlyNpm -Arguments @('ci') }
Invoke-ShiftlyNpm -Arguments @('run', 'build')
Write-Host 'Откройте http://127.0.0.1:5174 — для остановки нажмите Ctrl+C.'
Invoke-ShiftlyNpm -Arguments @('run', 'preview', '--', '--port', '5174', '--strictPort')
