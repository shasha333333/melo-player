param([switch]$WithVocals, [string]$ModelSource, [string]$Uv = 'uv')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$service = Join-Path $root 'services/lyric-alignment'
$homeDir = Join-Path $root '.scratch/local/lyric-engine'
$env:UV_PYTHON_INSTALL_DIR = Join-Path $homeDir 'python'
$python = Join-Path $homeDir 'venv/Scripts/python.exe'
if (!(Test-Path $python)) {
    & $Uv venv --python 3.11 (Join-Path $homeDir 'venv')
    if ($LASTEXITCODE) { throw 'Python setup failed' }
}
& $Uv pip install --python $python --index-url https://download.pytorch.org/whl/cpu 'torch==2.16.0+cpu'
if ($LASTEXITCODE) { throw 'CPU runtime setup failed' }
& $Uv pip install --python $python -r (Join-Path $service 'requirements.txt')
if ($LASTEXITCODE) { throw 'Dependencies failed' }

$manifest = Get-Content -Raw (Join-Path $service 'models.json') | ConvertFrom-Json
foreach ($item in $manifest.PSObject.Properties) {
    if ($item.Name -eq 'vocal' -and !$WithVocals) { continue }
    $folder = Join-Path $homeDir $item.Name
    New-Item -ItemType Directory -Force $folder | Out-Null
    foreach ($file in $item.Value.files.PSObject.Properties) {
        $name = if ($item.Name -eq 'vocal') { 'vocal.onnx' } else { $file.Name }
        $target = Join-Path $folder $name
        if ((Test-Path $target) -and (Get-FileHash $target).Hash -eq $file.Value.sha256) { continue }
        if ($ModelSource) {
            $relative = if ($item.Name -eq 'vocal') { $name } else { "qwen/$name" }
            Copy-Item -LiteralPath (Join-Path $ModelSource $relative) -Destination "$target.part"
        } else {
            $url = "https://huggingface.co/$($item.Value.repo)/resolve/main/$($file.Name)"
            curl.exe -fL --retry 3 $url -o "$target.part"
            if ($LASTEXITCODE) { throw "Download failed for $name" }
        }
        if ((Get-FileHash "$target.part").Hash -ne $file.Value.sha256) { throw "Checksum mismatch for $name" }
        Move-Item -Force -LiteralPath "$target.part" -Destination $target
    }
}
