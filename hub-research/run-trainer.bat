@echo off
rem directive 38 - research trainer launcher (Windows). Safe to run any time: finished experiments are skipped, so it only trains when the data or the code changed.
rem usage: run-trainer.bat [data-dir]      (default: ..\hub\data of this repo copy)
setlocal
set "HERE=%~dp0"
if not "%~1"=="" set "DATA_DIR=%~1"
if "%DATA_DIR%"=="" set "DATA_DIR=%HERE%..\hub\data"
set "NODE=node"
if exist "%HERE%..\..\tools\node\node.exe" set "NODE=%HERE%..\..\tools\node\node.exe"
if exist "%HERE%..\tools\node\node.exe" set "NODE=%HERE%..\tools\node\node.exe"
if "%MEM%"=="" set "MEM=6144"
cd /d "%HERE%"
"%NODE%" trainer.js auto >> out\trainer.log 2>&1
exit /b %ERRORLEVEL%
