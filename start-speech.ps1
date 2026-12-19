param([switch]$Install)
$ErrorActionPreference = 'Stop'
$speechBackend = Join-Path $PSScriptRoot 'backend'
$speechPython = Join-Path $speechBackend '.venv-speech\Scripts\python.exe'
$speechLogs = Join-Path $PSScriptRoot '.local'
if ($Install) {
    if (-not (Test-Path -LiteralPath $speechPython)) {
        $speechSystemPython = (Get-Command python.exe -ErrorAction Stop).Source
        & $speechSystemPython -m venv (Join-Path $speechBackend '.venv-speech')
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the speech environment.' }
    }
    & $speechPython -m pip install --timeout 120 -r (Join-Path $speechBackend 'speech\requirements.txt')
    if ($LASTEXITCODE -ne 0) { throw 'Speech dependency installation failed.' }
}
if (-not (Test-Path -LiteralPath $speechPython)) {
    throw 'Install local speech dependencies first: .\start-speech.ps1 -Install'
}
try { $speechHealth = Invoke-RestMethod -Uri 'http://127.0.0.1:3002/health' -TimeoutSec 2 } catch { $speechHealth = $null }
if ($speechHealth) {
    Write-Output "Speech service is running (model ready: $($speechHealth.ready))."
    exit 0
}
New-Item -ItemType Directory -Path $speechLogs -Force | Out-Null
$speechLaunch = [Guid]::NewGuid().ToString('N')
$speechProcess = Start-Process -FilePath $speechPython -ArgumentList '-u','speech/server.py' `
    -WorkingDirectory $speechBackend -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $speechLogs "speech-$speechLaunch.log") `
    -RedirectStandardError (Join-Path $speechLogs "speech-$speechLaunch.error.log")
Write-Output "Local speech service started (PID $($speechProcess.Id)). The multilingual model downloads on its first start."
