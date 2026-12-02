# Registers the collector to start at Windows logon and restart if it exits. Run once:  powershell -ExecutionPolicy Bypass -File install-autostart.ps1
# Remove with:  schtasks /Delete /TN FinanceHubLive /F
$bat = Join-Path $PSScriptRoot 'start-hub-live.bat'
schtasks /Create /TN FinanceHubLive /TR "`"$bat`"" /SC ONLOGON /RL LIMITED /F
Write-Host "Registered. Start now with:  schtasks /Run /TN FinanceHubLive   then open http://127.0.0.1:8791/"
