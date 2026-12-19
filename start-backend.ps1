$ErrorActionPreference = 'Stop'
$backendDirectory = Join-Path $PSScriptRoot 'backend'
$runtimeDirectory = Join-Path $PSScriptRoot '.local'
$healthUrl = 'http://127.0.0.1:3001/api/health'
if (Test-Path -LiteralPath (Join-Path $backendDirectory '.venv-speech\Scripts\python.exe')) {
    & (Join-Path $PSScriptRoot 'start-speech.ps1')
}

function Test-Backend {
    try {
        $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 5
        return $health.status -eq 'ok'
    } catch { return $false }
}

if (Test-Backend) {
    Write-Output 'Backend is already running at http://127.0.0.1:3001'
    exit 0
}

# Use the installed Node executable directly, including when the calling shell
# supplies its own Node wrapper. Run independently of the launching terminal.
$nodeExecutable = Join-Path $env:ProgramFiles 'nodejs\node.exe'
if (-not (Test-Path -LiteralPath $nodeExecutable)) {
    $nodeExecutable = (Get-Command node.exe -ErrorAction Stop).Source
}
if (-not (Test-Path -LiteralPath (Join-Path $backendDirectory '.env'))) {
    throw 'Configure backend/.env before starting the backend.'
}
New-Item -ItemType Directory -Path $runtimeDirectory -Force | Out-Null
$launchId = [Guid]::NewGuid().ToString('N')
$outputLog = Join-Path $runtimeDirectory "backend-$launchId.log"
$errorLog = Join-Path $runtimeDirectory "backend-$launchId.error.log"
$backendProcess = Start-Process -FilePath $nodeExecutable `
    -ArgumentList '--env-file=.env', 'dev.js' `
    -WorkingDirectory $backendDirectory -WindowStyle Hidden `
    -RedirectStandardOutput $outputLog -RedirectStandardError $errorLog -PassThru

for ($attempt = 0; $attempt -lt 10; $attempt++) {
    if ($backendProcess.HasExited) {
        throw "Backend exited. See $errorLog"
    }
    if (Test-Backend) {
        Write-Output "Backend running at http://127.0.0.1:3001 (PID $($backendProcess.Id))"
        exit 0
    }
    Start-Sleep -Milliseconds 500
}
throw "Backend did not become ready. See $outputLog and $errorLog"
