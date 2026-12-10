# Gera os ícones do app Android (android/app/src/main/res/mipmap-*) a partir de public/icons/.
# Uso: powershell -File scripts/android-icons.ps1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$res = Join-Path $root 'android\app\src\main\res'
$icon = Join-Path $root 'public\icons\icon-512.png'
$maskable = Join-Path $root 'public\icons\icon-maskable-512.png'

function Save-Resized($src, $dest, $size) {
  $img = [Drawing.Image]::FromFile($src)
  $bmp = New-Object Drawing.Bitmap $size, $size
  $g = [Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.DrawImage($img, 0, 0, $size, $size)
  $bmp.Save($dest, [Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose(); $img.Dispose()
}

$densities = @{ 'mdpi' = 1.0; 'hdpi' = 1.5; 'xhdpi' = 2.0; 'xxhdpi' = 3.0; 'xxxhdpi' = 4.0 }
foreach ($d in $densities.Keys) {
  $dir = Join-Path $res "mipmap-$d"
  $legacy = [int](48 * $densities[$d])
  $fg = [int](108 * $densities[$d])
  Save-Resized $icon (Join-Path $dir 'ic_launcher.png') $legacy
  Save-Resized $icon (Join-Path $dir 'ic_launcher_round.png') $legacy
  Save-Resized $maskable (Join-Path $dir 'ic_launcher_foreground.png') $fg
}
Write-Output 'Ícones gerados.'
