@echo off
setlocal
cd /d "%~dp0"
if not exist "backend\.env" (
  copy "backend\.env.example" "backend\.env" >nul
  echo First start: enter your Supabase DATABASE_URL in the file that opens.
  echo Save the file, close Notepad, then run START.cmd again.
  start /wait notepad.exe "backend\.env"
  exit /b
)
"runtime\node\node.exe" --env-file=backend/.env portable-server.mjs
pause
