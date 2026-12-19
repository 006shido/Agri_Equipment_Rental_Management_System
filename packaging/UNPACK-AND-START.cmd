@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "PS_SCRIPT=%TEMP%\agri_unpack_%RANDOM%.ps1"
> "%PS_SCRIPT%" (
  echo $ErrorActionPreference = 'Stop'
  echo $dir = (Get-Location^).Path
  echo $parts = Get-ChildItem -LiteralPath $dir -Filter 'AgriRental-Windows-x64.zip.*' ^| Where-Object { $_.Name -match '\.\d{3}$' } ^| Sort-Object Name
  echo if (-not $parts^) { throw 'No split archive parts (AgriRental-Windows-x64.zip.001, .002, ...) found in this folder.' }
  echo Write-Host "Found $($parts.Count) archive part(s)." -ForegroundColor Cyan
  echo $sumFile = Join-Path $dir 'SHA256SUMS.txt'
  echo if (Test-Path -LiteralPath $sumFile^) {
  echo   Write-Host 'Verifying SHA-256 checksums...' -ForegroundColor Cyan
  echo   foreach ($line in Get-Content -LiteralPath $sumFile^) {
  echo     if ($line -match '^([0-9a-fA-F]{64})\s+\*?(.+)$'^) {
  echo       $expected = $matches[1].ToLowerInvariant(^)
  echo       $name = $matches[2].Trim(^)
  echo       $file = Join-Path $dir $name
  echo       if (-not (Test-Path -LiteralPath $file^)^) { throw "Missing file: $name" }
  echo       $actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256^).Hash.ToLowerInvariant(^)
  echo       if ($actual -ne $expected^) { throw "Checksum mismatch for $name. Re-download that part from GitHub Releases." }
  echo       Write-Host "  OK  $name" -ForegroundColor Green
  echo     }
  echo   }
  echo }
  echo $joined = Join-Path $dir 'AgriRental-Windows-x64.joined.zip'
  echo if (Test-Path -LiteralPath $joined^) { Remove-Item -LiteralPath $joined -Force }
  echo Write-Host 'Combining archive parts...' -ForegroundColor Cyan
  echo $out = [System.IO.File]::Create($joined^)
  echo try {
  echo   $buf = New-Object byte[] (8 * 1024 * 1024^)
  echo   foreach ($p in $parts^) {
  echo     Write-Host "  Adding $($p.Name)..."
  echo     $in = [System.IO.File]::OpenRead($p.FullName^)
  echo     try {
  echo       while (($read = $in.Read($buf, 0, $buf.Length^)^) -gt 0^) { $out.Write($buf, 0, $read^) }
  echo     } finally { $in.Dispose(^) }
  echo   }
  echo } finally { $out.Dispose(^) }
  echo Write-Host 'Extracting package (this may take a few minutes)...' -ForegroundColor Cyan
  echo $tar = Join-Path $env:SystemRoot 'System32\tar.exe'
  echo if (-not (Test-Path -LiteralPath $tar^)^) { throw 'Windows tar.exe not found (Windows 10/11 required).' }
  echo ^& $tar -xf $joined -C $dir
  echo if ($LASTEXITCODE -ne 0^) { throw "Extraction failed with exit code $LASTEXITCODE" }
  echo Remove-Item -LiteralPath $joined -Force -ErrorAction SilentlyContinue
  echo Write-Host 'Extraction complete!' -ForegroundColor Green
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%PS_SCRIPT%"
set "RC=%ERRORLEVEL%"
del "%PS_SCRIPT%" >nul 2>&1

if not "%RC%"=="0" (
  echo.
  echo Unpack failed. Make sure all release parts are in this folder and you have enough free disk space.
  pause
  exit /b %RC%
)

if exist "AgriRental-Windows-x64\START.cmd" (
  echo Launching AgriRental...
  cd /d "AgriRental-Windows-x64"
  call "START.cmd"
) else (
  echo Extracted, but AgriRental-Windows-x64\START.cmd was not found.
  pause
)
