@echo off
setlocal
set "KAOS_NODE=node"
where.exe node >nul 2>nul
if errorlevel 1 if exist "%~dp0.tools\node-path.txt" set /p KAOS_NODE=<"%~dp0.tools\node-path.txt"
for %%i in ("%KAOS_NODE%") do if exist "%%~fi" set "PATH=%%~dpi;%PATH%"
if exist "%~dp0.tools\npm\bin\npm-cli.js" (
  "%KAOS_NODE%" "%~dp0.tools\npm\bin\npm-cli.js" %*
) else (
  echo Yerel npm bulunamadi.
  exit /b 1
)
