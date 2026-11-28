$ErrorActionPreference = "Stop"

$jdk21 = "C:\Program Files\Java\jdk-21.0.10"
if (Test-Path $jdk21) {
  $env:JAVA_HOME = $jdk21
  $env:Path = "$jdk21\bin;$env:Path"
}

$sdkDir = "$env:LOCALAPPDATA\Android\sdk"
if (-not $env:ANDROID_HOME -and (Test-Path $sdkDir)) {
  $env:ANDROID_HOME = $sdkDir
  $env:ANDROID_SDK_ROOT = $sdkDir
}

Write-Host "==> 1/3 Compilando bundle web de UBIKA..." -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "==> 2/3 Sincronizando assets con Capacitor Android..." -ForegroundColor Cyan
npx cap sync android
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "==> 3/3 Compilando APK debug con Gradle (JDK 21)..." -ForegroundColor Cyan
Push-Location android
try {
  .\gradlew.bat assembleDebug --no-daemon
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  Pop-Location
}

$apkPath = Join-Path (Get-Location) "android\app\build\outputs\apk\debug\app-debug.apk"
if (Test-Path $apkPath) {
  $sizeMb = [math]::Round((Get-Item $apkPath).Length / 1MB, 2)
  Write-Host "`nAPK compilado correctamente: $apkPath ($sizeMb MB)" -ForegroundColor Green
}
