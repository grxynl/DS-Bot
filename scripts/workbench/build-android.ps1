param(
  [string]$SdkRoot = $env:ANDROID_HOME,
  [string]$JavaHome = $env:JAVA_HOME,
  [Parameter(Mandatory)][string]$Keystore,
  [Parameter(Mandatory)][string]$PasswordFile,
  [string]$KeyAlias = 'datacenter-mobile',
  [string]$Proxy = '',
  [switch]$InstallDependencies
)
$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
foreach ($file in @($Keystore, $PasswordFile)) {
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw 'The original signing key and password file are required.' }
}
if (-not (Test-Path -LiteralPath (Join-Path $SdkRoot 'platforms/android-36/android.jar'))) { throw 'Android SDK 36 is required.' }
if (-not (Test-Path -LiteralPath (Join-Path $JavaHome 'bin/java.exe'))) { throw 'A full JDK 21 or newer is required.' }
$savedEnv = @{}
foreach ($name in @('JAVA_HOME', 'ANDROID_HOME', 'PATH', 'CI', 'DSBOT_ANDROID_KEYSTORE', 'DSBOT_ANDROID_KEYSTORE_PASSWORD', 'DSBOT_ANDROID_KEY_ALIAS', 'GRADLE_OPTS')) {
  $savedEnv[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}
try {
  $env:JAVA_HOME = $JavaHome
  $env:ANDROID_HOME = $SdkRoot
  $env:PATH = "$(Join-Path $JavaHome 'bin');$env:PATH"
  $env:CI = '1'
  $env:DSBOT_ANDROID_KEYSTORE = [IO.Path]::GetFullPath($Keystore)
  $env:DSBOT_ANDROID_KEYSTORE_PASSWORD = [IO.File]::ReadAllText([IO.Path]::GetFullPath($PasswordFile)).Trim()
  $env:DSBOT_ANDROID_KEY_ALIAS = $KeyAlias
  if ($Proxy) {
    $proxyUri = [Uri]$Proxy
    if ($proxyUri.Scheme -ne 'http' -or $proxyUri.UserInfo) { throw 'Use an HTTP proxy URL without embedded credentials.' }
    $env:GRADLE_OPTS = "-Dhttp.proxyHost=$($proxyUri.Host) -Dhttp.proxyPort=$($proxyUri.Port) -Dhttps.proxyHost=$($proxyUri.Host) -Dhttps.proxyPort=$($proxyUri.Port)"
  }
  if ($InstallDependencies) {
    foreach ($package in @('link', 'mobile')) {
      Push-Location (Join-Path $repoRoot $package)
      try { & npm.cmd ci --no-audit --no-fund; if ($LASTEXITCODE) { throw "Dependency installation failed: $package" } } finally { Pop-Location }
    }
  }
  Push-Location (Join-Path $repoRoot 'mobile')
  try { & npx.cmd expo prebuild --platform android --no-install; if ($LASTEXITCODE) { throw 'Expo prebuild failed.' } } finally { Pop-Location }
  Push-Location (Join-Path $repoRoot 'mobile/android')
  try {
    & ./gradlew.bat assembleRelease '-PreactNativeArchitectures=arm64-v8a' --init-script (Join-Path $PSScriptRoot 'windows-native.gradle') --console=plain --no-daemon
    if ($LASTEXITCODE) { throw 'Android build failed.' }
  } finally { Pop-Location }
  $apk = Join-Path $repoRoot 'mobile/android/app/build/outputs/apk/release/app-release.apk'
  $buildTools = Get-ChildItem -LiteralPath (Join-Path $SdkRoot 'build-tools') -Directory | Sort-Object Name -Descending | Select-Object -First 1
  & (Join-Path $buildTools.FullName 'apksigner.bat') verify --verbose --print-certs $apk
  if ($LASTEXITCODE) { throw 'APK signature verification failed.' }
  Get-FileHash -LiteralPath $apk -Algorithm SHA256
  Write-Output "APK: $apk"
} finally {
  foreach ($name in $savedEnv.Keys) { [Environment]::SetEnvironmentVariable($name, $savedEnv[$name], 'Process') }
}
