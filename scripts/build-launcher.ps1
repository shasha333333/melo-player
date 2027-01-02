$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$icon = Join-Path $PSScriptRoot '../.scratch/local/MeloPlayer.ico'
New-Item -ItemType Directory -Force (Split-Path $icon) | Out-Null
# Match public/favicon.svg.
$bitmap = [System.Drawing.Bitmap]::new(64,64)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = 'AntiAlias'
$graphics.Clear([System.Drawing.ColorTranslator]::FromHtml('#f4f2ec'))
$points = foreach ($pair in '19,44 19,20 25,20 32,33 39,20 45,20 45,44 40,44 40,29 32,43 24,29 24,44'.Split(' ')) {
    $x,$y = $pair.Split(',')
    [System.Drawing.Point]::new($x,$y)
}
$graphics.FillPolygon([System.Drawing.Brushes]::Black, [System.Drawing.Point[]]$points)
$stream = [IO.File]::Create($icon)
try { [System.Drawing.Icon]::FromHandle($bitmap.GetHicon()).Save($stream) }
finally { $stream.Dispose(); $graphics.Dispose(); $bitmap.Dispose() }

& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /optimize "/win32icon:$icon" "/out:$PSScriptRoot\Melo Player.exe" "$PSScriptRoot\MeloPlayer.cs"
if ($LASTEXITCODE) { throw 'Melo Player build failed' }
