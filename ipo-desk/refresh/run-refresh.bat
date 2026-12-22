@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo IPO Desk refresh - turn VPN OFF (TSETMC answers only from inside Iran)
node ipo-refresh.js
if errorlevel 1 (
  echo.
  echo Refresh failed. Is Node.js installed and the VPN off? See the messages above.
  pause
  exit /b 1
)
start "" "%~dp0..\index.html"
