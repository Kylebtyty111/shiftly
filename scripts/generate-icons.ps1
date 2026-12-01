$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$projectRoot = Split-Path -Parent $PSScriptRoot
$sourcePath = Join-Path $projectRoot 'Logo\Лого Shiftly.png'
if (-not (Test-Path -LiteralPath $sourcePath)) { $sourcePath = Join-Path $projectRoot 'public\branding\shiftly-logo.png' }
$sourceImage = [System.Drawing.Image]::FromFile($sourcePath)
try {
  foreach ($item in @(@(256, 'branding\shiftly-logo.png', $false), @(192, 'icons\icon-192.png', $true), @(512, 'icons\icon-512.png', $true), @(512, 'icons\maskable-512.png', $true), @(180, 'icons\apple-touch-icon.png', $true))) {
    $size = [int]$item[0]
    $outputPath = Join-Path $projectRoot ('public\' + $item[1])
    New-Item -ItemType Directory -Path (Split-Path -Parent $outputPath) -Force | Out-Null
    $bitmap = [System.Drawing.Bitmap]::new($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.Clear($(if ($item[2]) { [System.Drawing.ColorTranslator]::FromHtml('#F7F5F0') } else { [System.Drawing.Color]::Transparent }))
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.DrawImage($sourceImage, [System.Drawing.Rectangle]::new(0, 0, $size, $size))
    $bitmap.Save($outputPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose(); $bitmap.Dispose()
  }
} finally { $sourceImage.Dispose() }
