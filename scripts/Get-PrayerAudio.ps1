# Downloads the recorded narration MP3s from the original Grace Prayers site into site/audio.
# Run from the repo root:  pwsh ./scripts/Get-PrayerAudio.ps1
param([string]$Source = 'https://grace-prayers.pages.dev/audio')

$root   = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root 'site/audio'
$ids    = Get-Content (Join-Path $outDir 'ids.txt') | Where-Object { $_.Trim() }
$ok = 0; $missing = @()

foreach ($id in $ids) {
  $dest = Join-Path $outDir "$id.mp3"
  try {
    Invoke-WebRequest -Uri "$Source/$id.mp3" -OutFile $dest -UseBasicParsing -ErrorAction Stop
    if ((Get-Item $dest).Length -lt 5000) { Remove-Item $dest; $missing += $id } else { $ok++ }
  } catch { $missing += $id }
}

foreach ($logo in 'logo-navy.png','logo-cream.png') {
  try { Invoke-WebRequest -Uri (($Source -replace '/audio$','') + "/$logo") -OutFile (Join-Path $root "site/$logo") -UseBasicParsing -ErrorAction Stop } catch { Write-Warning "Could not download $logo" }
}
Write-Host "Downloaded $ok of $($ids.Count) files to $outDir (plus header logos to site/)"
if ($missing) { Write-Warning ("No audio for: " + ($missing -join ', ') + "  (set 'Has Audio' to FALSE for these in the Sheet)") }
