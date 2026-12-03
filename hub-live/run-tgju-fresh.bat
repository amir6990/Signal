@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "RUNNER="
where node >nul 2>nul && set "RUNNER=node"
if not defined RUNNER if exist "%LOCALAPPDATA%\Programs\Finance Hub\Finance Hub.exe" (
  set "ELECTRON_RUN_AS_NODE=1"
  set "RUNNER="%LOCALAPPDATA%\Programs\Finance Hub\Finance Hub.exe""
)
if not defined RUNNER (
  echo Neither Node.js nor the installed Finance Hub app was found.
  echo Install Finance Hub 1.0.11 or Node.js LTS, then run this again.
  pause & exit /b 1
)
echo Live-source probe. Keep your VPN/proxy client (Happ / v2rayN) running.
echo Enter the SOCKS5 port shown in Happ (Settings, "SOCKS5 proxy"; yours was 10808). Press Enter alone to run WITHOUT proxy.
set /p PORT=SOCKS5 port: 
if not "%PORT%"=="" (
  set HTTPS_PROXY=socks5://127.0.0.1:%PORT%
  set HTTP_PROXY=socks5://127.0.0.1:%PORT%
)
%RUNNER% tgju-fresh.js > tgju-fresh-report.txt 2>&1 & type tgju-fresh-report.txt
echo.
echo Done. Send the file probe-report.md from this folder.
pause
