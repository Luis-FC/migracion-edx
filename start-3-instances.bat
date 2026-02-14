@echo off
REM Script para iniciar 3 instancias en paralelo

echo.
echo ╔════════════════════════════════════════════════════════════════╗
echo ║        🚀 ESCALAMIENTO HORIZONTAL - 3 INSTANCIAS               ║
echo ╚════════════════════════════════════════════════════════════════╝
echo.
echo 📊 Configuración:
echo    Instancias: 3
echo    CONCURRENCY por instancia: 13
echo    Total requests simultáneos: 39
echo.
echo 🚀 Iniciando instancias...
echo.

start "Instance 1/3" cmd /k "set INSTANCE_ID=1 && set TOTAL_INSTANCES=3 && set CONCURRENCY=13 && set METRICS_PORT=3000 && node index.js"
timeout /t 2 /nobreak >nul

start "Instance 2/3" cmd /k "set INSTANCE_ID=2 && set TOTAL_INSTANCES=3 && set CONCURRENCY=13 && set METRICS_PORT=3001 && node index.js"
timeout /t 2 /nobreak >nul

start "Instance 3/3" cmd /k "set INSTANCE_ID=3 && set TOTAL_INSTANCES=3 && set CONCURRENCY=13 && set METRICS_PORT=3002 && node index.js"

echo.
echo ✅ 3 instancias iniciadas
echo.
echo 📊 Métricas:
echo    Instance 1: http://localhost:3000/metrics
echo    Instance 2: http://localhost:3001/metrics
echo    Instance 3: http://localhost:3002/metrics
echo.
echo 📈 Throughput esperado: 540 docs/min (3 × 180)
echo.
pause
