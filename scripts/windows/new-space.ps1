<#
  Создаёт новое пространство: эмулятор Android 14 с Google Play.
  Пример:  .\new-space.ps1 -Name silo2
#>
param(
  [Parameter(Mandatory = $true)][ValidatePattern('^[a-z0-9_-]{1,32}$')][string]$Name,
  [int]$RamMb = 1536,
  [string]$DataSize = '6G',
  [string]$Image = 'system-images;android-34;google_apis_playstore;x86_64'
)
$ErrorActionPreference = 'Stop'
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$avdmanager = Join-Path $sdk 'cmdline-tools\latest\bin\avdmanager.bat'
$sdkmanager = Join-Path $sdk 'cmdline-tools\latest\bin\sdkmanager.bat'
if (-not (Test-Path $avdmanager)) { throw "Не найден avdmanager: $avdmanager. Сначала поставь Android SDK (см. README)." }

$imgDir = Join-Path $sdk (($Image -split ';') -join '\')
if (-not (Test-Path $imgDir)) { & $sdkmanager $Image }

# avdmanager prints harmless warnings to stderr (e.g. about devices.xml);
# in Windows PowerShell that would abort the script under 'Stop'.
$ErrorActionPreference = 'Continue'
'no' | & $avdmanager create avd --name $Name --package $Image --device 'pixel_6' --force 2>&1 | Out-Null
$ErrorActionPreference = 'Stop'
if ($LASTEXITCODE -ne 0) { throw "avdmanager завершился с кодом $LASTEXITCODE" }

$avdHome = if ($env:ANDROID_AVD_HOME) { $env:ANDROID_AVD_HOME } else { Join-Path $env:USERPROFILE '.android\avd' }
$ini = Join-Path $avdHome "$Name.avd\config.ini"
$cfg = Get-Content $ini
$set = @{
  'hw.ramSize' = "$RamMb"
  'disk.dataPartition.size' = $DataSize
  'PlayStore.enabled' = 'yes'
  'hw.keyboard' = 'yes'
  'hw.gpu.enabled' = 'yes'
  'hw.gpu.mode' = 'host'
  'hw.cpu.ncore' = '2'
  'hw.lcd.width' = '720'
  'hw.lcd.height' = '1520'
  'hw.lcd.density' = '280'
  'hw.audioInput' = 'no'
  'hw.audioOutput' = 'no'
  'hw.camera.back' = 'none'
  'hw.camera.front' = 'none'
  'hw.gps' = 'no'
  'hw.sensors.proximity' = 'no'
  'hw.sensors.magnetic_field' = 'no'
  'hw.sensors.orientation' = 'no'
  'hw.sensors.temperature' = 'no'
  'vm.heapSize' = '192'
  'fastboot.forceColdBoot' = 'no'
}
foreach ($k in $set.Keys) {
  $line = "$k=$($set[$k])"
  if ($cfg -match "^$([regex]::Escape($k))\s*=") { $cfg = $cfg -replace "^$([regex]::Escape($k))\s*=.*$", $line }
  else { $cfg += $line }
}
Set-Content -Path $ini -Value $cfg -Encoding ASCII
Write-Host "Пространство '$Name' создано. Запуск: .\start-spaces.ps1 -Names $Name"
Write-Host "После первого запуска облегчи его: .\slim-space.ps1 -Serial emulator-<порт>"
