$ErrorActionPreference = 'Stop'
# Read only inspection settings as data; never execute .env.
$settings = @{}
$envFile = Join-Path $PSScriptRoot 'backend/.env'
if (Test-Path -LiteralPath $envFile) {
    foreach ($line in Get-Content -LiteralPath $envFile) {
        if ($line -match '^\s*(AGRIVISION_(?:DIR|PYTHON|PORT|URL))\s*=\s*(.*?)\s*$') {
            $key = $Matches[1]
            $value = $Matches[2]
            if ($value -match '^(["''])(.*)\1$') { $value = $Matches[2] }
            else { $value = ($value -replace '\s+#.*$', '').Trim() }
            $settings[$key] = $value
        }
    }
}
function Get-InspectionSetting($name, $fallback) {
    $value = [Environment]::GetEnvironmentVariable($name)
    if ($value) { return $value }
    if ($settings[$name]) { return $settings[$name] }
    return $fallback
}
function Resolve-ProjectPath($value) {
    if ([IO.Path]::IsPathRooted($value)) { return $value }
    return [IO.Path]::GetFullPath((Join-Path $PSScriptRoot $value))
}
$visionDir = Resolve-ProjectPath (Get-InspectionSetting 'AGRIVISION_DIR' 'inspection')
$pythonExe = Resolve-ProjectPath (Get-InspectionSetting 'AGRIVISION_PYTHON' '.venv-inspection/Scripts/python.exe')
$serviceUrl = Get-InspectionSetting 'AGRIVISION_URL' ''
$port = [int](Get-InspectionSetting 'AGRIVISION_PORT' '8000')
if ($serviceUrl) {
    $uri = [Uri]$serviceUrl
    if (-not $uri.IsAbsoluteUri -or $uri.Scheme -notin @('http', 'https')) {
        throw 'AGRIVISION_URL must be an absolute HTTP or HTTPS URL.'
    }
    $port = $uri.Port
} else { $serviceUrl = "http://127.0.0.1:$port" }
if ($port -lt 1 -or $port -gt 65535) { throw 'Invalid inspection port.' }
$statusUrl = $serviceUrl.TrimEnd('/') + '/api/status'
function Test-VisionService {
    try { return (Invoke-RestMethod -Uri $statusUrl -TimeoutSec 3).ok -eq $true }
    catch { return $false }
}
if (Test-VisionService) {
    Write-Output "AgriVision AI is already running at $serviceUrl"
    exit 0
}
if ($serviceUrl -notmatch '^http://(127\.0\.0\.1|localhost)(:\d+)?/?$') {
    throw "The configured inspection service at $serviceUrl is unavailable. Start it on its host."
}
if (-not (Test-Path -LiteralPath (Join-Path $visionDir 'app.py'))) {
    throw "AgriVision app.py not found in $visionDir. Restore the inspection folder from GitHub."
}
if (-not (Test-Path -LiteralPath $pythonExe)) {
    throw 'Inspection Python is not installed. Run: python inspection/setup.py'
}
$runtimeDir = Join-Path $PSScriptRoot '.local'
New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
$launchId = [Guid]::NewGuid().ToString('N')
$outLog = Join-Path $runtimeDir "inspection-$launchId.log"
$errLog = Join-Path $runtimeDir "inspection-$launchId.error.log"
$proc = Start-Process -FilePath $pythonExe `
    -ArgumentList '-u', 'app.py', '--port', "$port" `
    -WorkingDirectory $visionDir -WindowStyle Hidden `
    -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
for ($attempt = 0; $attempt -lt 120; $attempt++) {
    if ($proc.HasExited) { throw "AgriVision AI exited early. See $errLog" }
    if (Test-VisionService) {
        Write-Output "AgriVision AI running at $serviceUrl (PID $($proc.Id))"
        exit 0
    }
    Start-Sleep -Milliseconds 1000
}
throw "AgriVision AI did not become ready in time. See $outLog and $errLog"
