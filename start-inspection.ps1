$ErrorActionPreference = 'Stop'
$visionDir = if ($env:AGRIVISION_DIR) { $env:AGRIVISION_DIR } else { 'C:\Users\Abel\Desktop\Opencv\opencv' }
$pythonExe = if ($env:AGRIVISION_PYTHON) { $env:AGRIVISION_PYTHON } else { 'C:\Users\Abel\Desktop\AIModels\dinov2-main\.venv\Scripts\python.exe' }
$port = if ($env:AGRIVISION_PORT) { [int]$env:AGRIVISION_PORT } else { 8000 }
$statusUrl = "http://127.0.0.1:$port/api/status"

function Test-VisionService {
    try {
        $res = Invoke-RestMethod -Uri $statusUrl -TimeoutSec 3
        return $res.ok -eq $true
    } catch { return $false }
}

if (Test-VisionService) {
    Write-Output "AgriVision AI is already running at http://127.0.0.1:$port"
    exit 0
}

if (-not (Test-Path -LiteralPath (Join-Path $visionDir 'app.py'))) {
    throw "AgriVision AI app.py not found in $visionDir"
}
if (-not (Test-Path -LiteralPath $pythonExe)) {
    throw "Python executable not found at $pythonExe"
}

$runtimeDir = Join-Path $PSScriptRoot '.local'
New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
$launchId = [Guid]::NewGuid().ToString('N')
$outLog = Join-Path $runtimeDir "inspection-$launchId.log"
$errLog = Join-Path $runtimeDir "inspection-$launchId.error.log"

$proc = Start-Process -FilePath $pythonExe `
    -ArgumentList 'app.py', '--port', "$port" `
    -WorkingDirectory $visionDir -WindowStyle Hidden `
    -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru

for ($attempt = 0; $attempt -lt 30; $attempt++) {
    if ($proc.HasExited) {
        throw "AgriVision AI exited early. See $errLog"
    }
    if (Test-VisionService) {
        Write-Output "AgriVision AI running at http://127.0.0.1:$port (PID $($proc.Id))"
        exit 0
    }
    Start-Sleep -Milliseconds 1000
}
throw "AgriVision AI did not become ready in time. See $outLog and $errLog"
