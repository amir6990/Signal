@echo off
rem directive 38 - OPTIONAL: run once to make the trainer automatic (daily 02:30, lowest priority). Needs your approval because it creates a Windows scheduled task.
rem remove later with:  schtasks /Delete /TN FinanceHubTrainer /F
setlocal
set "HERE=%~dp0"
schtasks /Create /TN FinanceHubTrainer /SC DAILY /ST 02:30 /RL LIMITED /F /TR "\"%HERE%run-trainer.bat\"" && echo Task created. It runs run-trainer.bat daily; create out\PAUSE to pause it.
