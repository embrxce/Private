<#
  Запускает пространства. Каждое получает свой порт: 5554, 5556, 5558...
  adb-серийник пространства = emulator-<порт>, его и пишем в silo.config.json.
  Пример:  .\start-spaces.ps1 -Names silo1,silo2           (с окнами, чтобы войти в аккаунты)
           .\start-spaces.ps1 -Names silo1,silo2 -Headless (без окон, для постоянной работы)
#>
param(
  [Parameter(Mandatory = $true)][string[]]$Names,
  [switch]$Headless,
  [int]$FirstPort = 5554
)
$ErrorActionPreference = 'Stop'
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$emulator = Join-Path $sdk 'emulator\emulator.exe'
$adb = Join-Path $sdk 'platform-tools\adb.exe'

$port = $FirstPort
foreach ($n in $Names) {
  $emuArgs = @('-avd', $n, '-port', "$port", '-no-boot-anim', '-no-audio')
  if ($Headless) { $emuArgs += '-no-window' }
  Start-Process -FilePath $emulator -ArgumentList $emuArgs -WindowStyle Minimized
  Write-Host "$n -> emulator-$port"
  $port += 2
}

Write-Host 'Жду загрузки...'
$port = $FirstPort
foreach ($n in $Names) {
  $serial = "emulator-$port"
  & $adb -s $serial wait-for-device
  do { Start-Sleep 3; $b = (& $adb -s $serial shell getprop sys.boot_completed 2>$null) } while ("$b".Trim() -ne '1')
  # Не даём системе усыплять пространство: иначе пуши приходят с задержкой.
  & $adb -s $serial shell svc power stayon true | Out-Null
  & $adb -s $serial shell settings put global stay_on_while_plugged_in 7 | Out-Null
  & $adb -s $serial shell dumpsys deviceidle disable | Out-Null
  # Без анимаций интерфейс заметно отзывчивее, особенно через трансляцию на телефон.
  foreach ($k in 'window_animation_scale', 'transition_animation_scale', 'animator_duration_scale') {
    & $adb -s $serial shell settings put global $k 0 | Out-Null
  }
  Write-Host "$n готово ($serial)"
  $port += 2
}
