@echo off
REM Script para iniciar una instancia individual
REM Uso: start-instance.bat <INSTANCE_ID> <TOTAL_INSTANCES> <CONCURRENCY>

set INSTANCE_ID=%1
set TOTAL_INSTANCES=%2
set CONCURRENCY=%3
set METRICS_PORT=%4

if "%INSTANCE_ID%"=="" (
    echo Error: Falta INSTANCE_ID
    echo Uso: start-instance.bat ^<INSTANCE_ID^> ^<TOTAL_INSTANCES^> ^<CONCURRENCY^> ^<METRICS_PORT^>
    exit /b 1
)

if "%TOTAL_INSTANCES%"=="" set TOTAL_INSTANCES=6
if "%CONCURRENCY%"=="" set CONCURRENCY=8
if "%METRICS_PORT%"=="" set /a METRICS_PORT=3000+%INSTANCE_ID%-1

echo.
echo ========================================
echo   Instancia %INSTANCE_ID%/%TOTAL_INSTANCES%
echo ========================================
echo   CONCURRENCY: %CONCURRENCY%
echo   METRICS_PORT: %METRICS_PORT%
echo ========================================
echo.

node index.js
