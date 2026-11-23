# Rebuilds the ECLIPSE art. Inputs are only read.
#   eclipse-base.png   detailed blood-red wallpaper (moon top-right), the starting image;
#                      when missing, the original scene is painted by scene.js
#   -> base dimmed + bloom + crimson haze (moon, horizon), then the glyph layer
#   -> eclipse-art-vN.png   the base, dimmed, with an ASCII-art treatment on top (WT backgroundImage):
#                          fine glyph grid coloured by the picture, glyph glow on bright areas,
#                          dark row gaps like terminal lines, and a light vignette
#   -> sigil.txt           the small Templar cross for the dossier
# Usage: powershell -File build.ps1 [-Base my-picture.png] [-OutFile file.png]
#   -OutFile writes just that image (no Windows Terminal changes); otherwise:
#   Windows Terminal caches images by path, so every build is written under a new
#   name (vN+1), settings.json is pointed at it and the previous build is removed.
#   Open windows pick it up on their next settings reload or restart.
param([string]$Base = "", [int]$CellW = 7, [int]$CellH = 14, [double]$BaseDim = 0.66,
      [double]$Bloom = 0.08, [int]$Pixel = 2, [int]$GlyphA = 95, [double]$MoonX = 0.76, [double]$MoonY = 0.135,
      [string]$OutFile = "")
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $Base) { $Base = Join-Path $dir 'eclipse-base.png' }
$painted = $null
if (-not (Test-Path $Base)) {                     # no picture of your own: paint the original scene
  $painted = Join-Path $env:TEMP 'eclipse-scene.bmp'
  node (Join-Path $dir 'scene.js') $painted
  if ($LASTEXITCODE) { throw 'scene.js failed' }
  $Base = $painted
}
$render = Join-Path $dir 'render.js'

# 1. cross -> sigil.txt
$txt = node $render cross
if ($LASTEXITCODE) { throw 'render.js cross failed' }
[IO.File]::WriteAllText((Join-Path $dir 'sigil.txt'), (($txt -join "`n") + "`n"), (New-Object Text.UTF8Encoding $false))

# 2. base -> character grid
$img = [System.Drawing.Image]::FromFile($Base)
$W = $img.Width; $H = $img.Height
$cols = [int][Math]::Floor($W / $CellW); $rows = [int][Math]::Floor($H / $CellH)
$small = New-Object System.Drawing.Bitmap ($cols * 4), ($rows * 8), ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$g = [System.Drawing.Graphics]::FromImage($small)
$g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
$g.DrawImage($img, (New-Object System.Drawing.Rectangle 0, 0, $small.Width, $small.Height), 0, 0, ($cols * $CellW), ($rows * $CellH), 'Pixel')
$g.Dispose()
$tmp = Join-Path $env:TEMP 'eclipse-wall-src.bmp'
$small.Save($tmp, [System.Drawing.Imaging.ImageFormat]::Bmp); $small.Dispose()
$grid = (node $render wall $tmp $cols $rows) | ConvertFrom-Json
if ($LASTEXITCODE) { throw 'render.js wall failed' }
Remove-Item $tmp

# 3. compose
$out = New-Object System.Drawing.Bitmap $W, $H, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$g = [System.Drawing.Graphics]::FromImage($out)
$g.Clear([System.Drawing.Color]::Black)
#   a) the picture as a dimmed pixel mosaic ($Pixel px blocks): fine enough to read
#      the scene, coarse enough to look like pixel art under the glyphs
$mos = New-Object System.Drawing.Bitmap ([int][Math]::Ceiling($cols * $CellW / $Pixel)), ([int][Math]::Ceiling($rows * $CellH / $Pixel))
$mg = [System.Drawing.Graphics]::FromImage($mos); $mg.InterpolationMode = 'HighQualityBicubic'; $mg.PixelOffsetMode = 'HighQuality'
$mg.DrawImage($img, (New-Object System.Drawing.Rectangle 0, 0, $mos.Width, $mos.Height), 0, 0, ($cols * $CellW), ($rows * $CellH), 'Pixel'); $mg.Dispose()
$g.InterpolationMode = 'NearestNeighbor'; $g.PixelOffsetMode = 'Half'
$cm = New-Object System.Drawing.Imaging.ColorMatrix
$cm.Matrix00 = $BaseDim; $cm.Matrix11 = $BaseDim; $cm.Matrix22 = $BaseDim
$ia = New-Object System.Drawing.Imaging.ImageAttributes; $ia.SetColorMatrix($cm)
$g.DrawImage($mos, (New-Object System.Drawing.Rectangle 0, 0, ($mos.Width * $Pixel), ($mos.Height * $Pixel)), 0, 0, $mos.Width, $mos.Height, 'Pixel', $ia)
$ia.Dispose(); $mos.Dispose(); $g.PixelOffsetMode = 'Default'
#   a2) bloom: a blurred, brightened copy laid over at low alpha (moon and ridge glow)
$blur = New-Object System.Drawing.Bitmap ([int]($W / 24)), ([int]($H / 24))
$bg2 = [System.Drawing.Graphics]::FromImage($blur); $bg2.InterpolationMode = 'HighQualityBilinear'
$bg2.DrawImage($img, 0, 0, $blur.Width, $blur.Height); $bg2.Dispose()
$cm2 = New-Object System.Drawing.Imaging.ColorMatrix
$cm2.Matrix00 = 2.2; $cm2.Matrix11 = 1.4; $cm2.Matrix22 = 1.4; $cm2.Matrix33 = $Bloom
$ia2 = New-Object System.Drawing.Imaging.ImageAttributes; $ia2.SetColorMatrix($cm2)
$g.InterpolationMode = 'HighQualityBilinear'
$g.DrawImage($blur, (New-Object System.Drawing.Rectangle 0, 0, $W, $H), 0, 0, $blur.Width, $blur.Height, 'Pixel', $ia2)
$ia2.Dispose(); $blur.Dispose(); $img.Dispose(); if ($painted) { Remove-Item $painted }
#   a3) atmosphere: crimson haze around the moon and along the horizon
$mp = New-Object System.Drawing.Drawing2D.GraphicsPath
$mr = $W * 0.16; $mp.AddEllipse([single]($MoonX * $W - $mr), [single]($MoonY * $H - $mr), [single]($mr * 2), [single]($mr * 2))
$mb = New-Object System.Drawing.Drawing2D.PathGradientBrush $mp
$mb.CenterColor = [System.Drawing.Color]::FromArgb(46, 150, 12, 16); $mb.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 150, 12, 16))
$g.FillPath($mb, $mp); $mb.Dispose(); $mp.Dispose()
$hz = New-Object System.Drawing.Drawing2D.LinearGradientBrush ((New-Object System.Drawing.Point 0, 0), (New-Object System.Drawing.Point 0, $H), ([System.Drawing.Color]::FromArgb(0, 0, 0, 0)), ([System.Drawing.Color]::FromArgb(0, 0, 0, 0)))
$blend = New-Object System.Drawing.Drawing2D.ColorBlend 4
$blend.Colors = @([System.Drawing.Color]::FromArgb(0, 120, 8, 12), [System.Drawing.Color]::FromArgb(0, 120, 8, 12), [System.Drawing.Color]::FromArgb(22, 120, 8, 12), [System.Drawing.Color]::FromArgb(0, 40, 2, 4))
$blend.Positions = @([single]0, [single]0.35, [single]0.6, [single]1)
$hz.InterpolationColors = $blend
$g.FillRectangle($hz, 0, 0, $W, $H); $hz.Dispose()
#   b) dark gap under every text row: reads as terminal lines
$gap = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(55, 0, 0, 0))
for ($r = 0; $r -lt $rows; $r++) { $g.FillRectangle($gap, 0, ($r * $CellH + $CellH - 3), $W, 3) }
$gap.Dispose()
#   c) glyphs, with a soft glow pass on the bright ones
$g.TextRenderingHint = 'AntiAliasGridFit'
$font = New-Object System.Drawing.Font 'JetBrains Mono', ([single]($CellH * 0.72)), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
$fmt = [System.Drawing.StringFormat]::GenericTypographic
$brushes = @{}
function Get-Brush($a, $r, $gg, $b) {
  $k = "$a,$r,$gg,$b"; $x = $brushes[$k]
  if (-not $x) { $x = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb($a, $r, $gg, $b)); $brushes[$k] = $x }
  $x
}
for ($r = 0; $r -lt $rows; $r++) {
  $row = $grid[$r]; $y = [single]($r * $CellH - $CellH * 0.08)
  for ($c = 0; $c -lt $cols; $c++) {
    $cell = $row[$c]; if ($null -eq $cell) { continue }
    $x = [single]($c * $CellW)
    if ($cell[4] -gt 0.82) {                       # glow: the same glyph, offset and faint
      $gb = Get-Brush ([int]($GlyphA * 0.4)) $cell[1] $cell[2] $cell[3]
      $g.DrawString([string]$cell[0], $font, $gb, ($x - 1), $y, $fmt); $g.DrawString([string]$cell[0], $font, $gb, ($x + 1), $y, $fmt)
    }
    $g.DrawString([string]$cell[0], $font, (Get-Brush $GlyphA $cell[1] $cell[2] $cell[3]), $x, $y, $fmt)
  }
}
#   c2) depth: the near foreground sinks into shadow, the horizon stays lit
$fg = New-Object System.Drawing.Drawing2D.LinearGradientBrush ((New-Object System.Drawing.Point 0, 0), (New-Object System.Drawing.Point 0, $H), ([System.Drawing.Color]::FromArgb(0, 0, 0, 0)), ([System.Drawing.Color]::FromArgb(0, 0, 0, 0)))
$fb = New-Object System.Drawing.Drawing2D.ColorBlend 3
$fb.Colors = @([System.Drawing.Color]::FromArgb(0, 4, 0, 1), [System.Drawing.Color]::FromArgb(0, 4, 0, 1), [System.Drawing.Color]::FromArgb(45, 4, 0, 1))
$fb.Positions = @([single]0, [single]0.68, [single]1)
$fg.InterpolationColors = $fb
$g.FillRectangle($fg, 0, 0, $W, $H); $fg.Dispose()
#   d) vignette toward the corners
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$path.AddEllipse([single](-$W * 0.25), [single](-$H * 0.25), [single]($W * 1.5), [single]($H * 1.5))
$vg = New-Object System.Drawing.Drawing2D.PathGradientBrush $path
$vg.CenterColor = [System.Drawing.Color]::FromArgb(0, 0, 0, 0)
$vg.SurroundColors = @([System.Drawing.Color]::FromArgb(115, 0, 0, 0))
$g.FillRectangle($vg, 0, 0, $W, $H)
$vg.Dispose(); $path.Dispose()
$brushes.Values | ForEach-Object { $_.Dispose() }; $font.Dispose(); $g.Dispose()
# 4. publish under a fresh name, repoint Windows Terminal, drop the old build
if ($OutFile) { $out.Save([IO.Path]::GetFullPath($OutFile), [System.Drawing.Imaging.ImageFormat]::Png); $out.Dispose(); "built $OutFile"; return }
$old = @(Get-ChildItem $dir -Filter 'eclipse-art-v*.png')
$n = 1 + (@($old | ForEach-Object { [int]($_.BaseName -replace '\D', '') }) + 0 | Measure-Object -Maximum).Maximum
$name = "eclipse-art-v$n.png"
$out.Save((Join-Path $dir $name), [System.Drawing.Imaging.ImageFormat]::Png); $out.Dispose()
$wt = Join-Path $env:LOCALAPPDATA 'Packages\Microsoft.WindowsTerminal_8wekyb3d8bbwe\LocalState\settings.json'
if (Test-Path $wt) {
  $json = [IO.File]::ReadAllText($wt)
  $new = [regex]::Replace($json, 'eclipse-art-v\d+\.png', $name)
  if ($new -ne $json) { [IO.File]::WriteAllText($wt, $new, (New-Object Text.UTF8Encoding $false)) }
}
$old | Remove-Item
"built $name"
