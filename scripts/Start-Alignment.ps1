$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$homeDir = Join-Path $root '.scratch/local/lyric-engine'
$python = Join-Path $homeDir 'venv/Scripts/python.exe'
if (!(Test-Path $python)) { throw 'Run scripts/Install-Alignment.ps1 first.' }
& $python -B -u (Join-Path $root 'services/lyric-alignment/server.py') $homeDir
exit $LASTEXITCODE
