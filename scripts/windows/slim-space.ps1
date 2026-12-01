<#
  «Облегчает» пространство, как Tiny11 для Windows: выключает ненужные
  встроенные приложения Android и уменьшает экран.
  Google Play, сервисы Google (нужны для пушей), WebView и Chrome (нужны
  для входа в аккаунты) не трогаются.

  Всё обратимо: приложения выключаются (pm disable-user), а не удаляются.
  Пример:   .\slim-space.ps1 -Serial emulator-5554
  Откат:    .\slim-space.ps1 -Serial emulator-5554 -Restore
#>
param(
  [string]$Serial = 'emulator-5554',
  [switch]$Restore,
  [switch]$KeepScreen,
  [string]$Size = '720x1520',
  [int]$Density = 280
)
$ErrorActionPreference = 'Continue'
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$adb = Join-Path $sdk 'platform-tools\adb.exe'

# Встроенные приложения, которые пространству для Riot/Max не нужны.
$bloat = @(
  'com.google.android.youtube',
  'com.google.android.apps.youtube.music',
  'com.google.android.apps.youtube.kids',
  'com.google.android.videos',
  'com.google.android.apps.maps',
  'com.google.android.apps.photos',
  'com.google.android.gm',
  'com.google.android.apps.docs',
  'com.google.android.apps.messaging',
  'com.google.android.dialer',
  'com.google.android.calendar',
  'com.google.android.deskclock',
  'com.google.android.calculator',
  'com.google.android.apps.tachyon',
  'com.google.android.apps.wellbeing',
  'com.google.android.apps.restore',
  'com.google.android.apps.googleassistant',
  'com.google.android.googlequicksearchbox',
  'com.google.android.apps.nbu.files',
  'com.google.android.apps.safetyhub',
  'com.google.android.apps.turbo',
  'com.google.android.as',
  'com.google.android.as.oss',
  'com.google.android.projection.gearhead',
  'com.google.android.feedback',
  'com.google.android.tts',
  'com.google.android.marvin.talkback',
  'com.google.android.printservice.recommendation',
  'com.google.android.apps.wallpaper',
  'com.google.android.GoogleCamera',
  'com.android.camera2',
  'com.android.musicfx',
  'com.android.dreams.basic',
  'com.android.dreams.phototable',
  'com.android.wallpaper.livepicker',
  'com.android.bips',
  'com.android.stk',
  'com.google.android.apps.healthdata',
  'com.google.android.health.connect.backuprestore'
)

$installed = (& $adb -s $Serial shell pm list packages) -replace '^package:', ''
$targets = $bloat | Where-Object { $installed -contains $_ }

foreach ($p in $targets) {
  if ($Restore) { & $adb -s $Serial shell pm enable $p | Out-Null }
  else {
    & $adb -s $Serial shell am force-stop $p | Out-Null
    & $adb -s $Serial shell pm disable-user --user 0 $p | Out-Null
  }
  Write-Host ("{0} {1}" -f ($(if ($Restore) { '+' } else { '-' })), $p)
}

if ($Restore) {
  & $adb -s $Serial shell settings put global package_verifier_enable 1 | Out-Null
  & $adb -s $Serial shell settings put secure location_mode 3 | Out-Null
  & $adb -s $Serial shell wm size reset | Out-Null
  & $adb -s $Serial shell wm density reset | Out-Null
  Write-Host 'Готово: всё включено обратно.'
  exit 0
}

if (-not $KeepScreen) {
  # Меньше экран = меньше памяти под графику и легче кадры для телефона.
  & $adb -s $Serial shell wm size $Size | Out-Null
  & $adb -s $Serial shell wm density $Density | Out-Null
}

# Фоновая мишура системы.
$settings = @(
  'global window_animation_scale 0',
  'global transition_animation_scale 0',
  'global animator_duration_scale 0',
  'global auto_time 1',
  'global package_verifier_enable 0',
  'global wifi_scan_always_enabled 0',
  'global ble_scan_always_enabled 0',
  'secure location_mode 0',
  'system screen_off_timeout 2147483647'
)
foreach ($s in $settings) { & $adb -s $Serial shell "settings put $s" | Out-Null }
& $adb -s $Serial shell svc power stayon true | Out-Null
& $adb -s $Serial shell dumpsys deviceidle disable | Out-Null

# Освободить то, что уже занято выключенными приложениями.
& $adb -s $Serial shell am kill-all | Out-Null
& $adb -s $Serial shell 'echo 3 > /proc/sys/vm/drop_caches' 2>$null | Out-Null

# Фильтруем в PowerShell: 5.1 портит кавычки в аргументах adb.
$mem = & $adb -s $Serial shell cat /proc/meminfo | Select-String -Pattern '^(MemTotal|MemAvailable):'
Write-Host "Выключено приложений: $($targets.Count)"
Write-Host (($mem | ForEach-Object { $_.Line -replace '\s+', ' ' }) -join '  /  ')
