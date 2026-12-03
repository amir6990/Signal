@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Live-source probe. Keep v2rayN running.
echo Enter the HTTP proxy port of v2rayN (shown in its status bar, often 10809). Press Enter alone to run WITHOUT proxy.
set /p PORT=Port: 
if not "%PORT%"=="" (
  set NODE_USE_ENV_PROXY=1
  set HTTPS_PROXY=http://127.0.0.1:%PORT%
  set HTTP_PROXY=http://127.0.0.1:%PORT%
)
node probe.js
echo.
echo Done. Send the file probe-report.md from this folder.
pause
