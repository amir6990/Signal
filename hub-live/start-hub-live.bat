@echo off
rem Starts the Finance Hub live-data collector. Edit PROXY if your PC reaches the internet only through v2rayN (typical HTTP port 10809 — check your client).
cd /d "%~dp0"
set NODE_USE_ENV_PROXY=1
rem set HTTPS_PROXY=http://127.0.0.1:10809
rem set HTTP_PROXY=http://127.0.0.1:10809
:loop
node main.js >> collector.log 2>&1
timeout /t 10 /nobreak >nul
goto loop
