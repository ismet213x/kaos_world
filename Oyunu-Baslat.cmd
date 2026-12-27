@echo off
cd /d "%~dp0"
setlocal
set "KAOS_NODE=node"
where.exe node >nul 2>nul
if errorlevel 1 if exist ".tools\node-path.txt" set /p KAOS_NODE=<".tools\node-path.txt"
if exist "node_modules\vite\bin\vite.js" (
  "%KAOS_NODE%" node_modules\vite\bin\vite.js --host 127.0.0.1 --open
) else (
  echo Once proje klasorunde npm ci komutunu calistirin.
  pause
)
