@echo off
REM Script para iniciar 6 instancias en paralelo
REM Cada instancia se ejecuta en una ventana separada

echo.
echo ╔════════════════════════════════════════════════════════════════╗
echo ║        🚀 ESCALAMIENTO HORIZONTAL - 6 INSTANCIAS               ║
echo ╚════════════════════════════════════════════════════════════════╝
echo.
echo 📊 Configuración:
echo    Instancias: 6
echo    CONCURRENCY por instancia: 8
echo    Total requests simultáneos: 48
echo.
echo ⚠️  IMPORTANTE:
echo    Verifica que el API pueda manejar 48 requests simultáneos
echo    Si el API colapsa, reduce CONCURRENCY en .env
echo.
echo 🚀 Iniciando instancias...
echo.

REM Cargar configuración
if exist .env.horizontal-6-instances (
    copy /Y .env.horizontal-6-instances .env >nul
    echo ✅ Configuración cargada desde .env.horizontal-6-instances
) else (
    echo ⚠️  Usando .env existente
)

echo.

REM Iniciar 6 instancias en ventanas separadas
start "Instance 1/6" cmd /k "set INSTANCE_ID=1 && set TOTAL_INSTANCES=6 && set CONCURRENCY=8 && set METRICS_PORT=3000 && node index.js"
timeout /t 2 /nobreak >nul

start "Instance 2/6" cmd /k "set INSTANCE_ID=2 && set TOTAL_INSTANCES=6 && set CONCURRENCY=8 && set METRICS_PORT=3001 && node index.js"
timeout /t 2 /nobreak >nul

start "Instance 3/6" cmd /k "set INSTANCE_ID=3 && set TOTAL_INSTANCES=6 && set CONCURRENCY=8 && set METRICS_PORT=3002 && node index.js"
timeout /t 2 /nobreak >nul

start "Instance 4/6" cmd /k "set INSTANCE_ID=4 && set TOTAL_INSTANCES=6 && set CONCURRENCY=8 && set METRICS_PORT=3003 && node index.js"
timeout /t 2 /nobreak >nul

start "Instance 5/6" cmd /k "set INSTANCE_ID=5 && set TOTAL_INSTANCES=6 && set CONCURRENCY=8 && set METRICS_PORT=3004 && node index.js"
timeout /t 2 /nobreak >nul

start "Instance 6/6" cmd /k "set INSTANCE_ID=6 && set TOTAL_INSTANCES=6 && set CONCURRENCY=8 && set METRICS_PORT=3005 && node index.js"

echo.
echo ✅ 6 instancias iniciadas en ventanas separadas
echo.
echo 📊 Métricas Prometheus:
echo    Instance 1: http://localhost:3000/metrics
echo    Instance 2: http://localhost:3001/metrics
echo    Instance 3: http://localhost:3002/metrics
echo    Instance 4: http://localhost:3003/metrics
echo    Instance 5: http://localhost:3004/metrics
echo    Instance 6: http://localhost:3005/metrics
echo.
echo 📈 Throughput esperado: 720 docs/min (6 × 120)
echo.
echo ⏹️  Para detener: Cierra cada ventana individualmente
echo.
pause
