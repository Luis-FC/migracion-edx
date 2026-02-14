@echo off
REM Script para iniciar 2 instancias en paralelo

echo.
echo ╔════════════════════════════════════════════════════════════════╗
echo ║        🚀 ESCALAMIENTO HORIZONTAL - 2 INSTANCIAS               ║
echo ╚════════════════════════════════════════════════════════════════╝
echo.
echo 📊 Configuración:
echo    Instancias: 2
echo    CONCURRENCY por instancia: 20
echo    Total requests simultáneos: 40
echo.

REM Cargar configuración
if exist .env.horizontal-2-instances (
    copy /Y .env.horizontal-2-instances .env >nul
    echo ✅ Configuración cargada desde .env.horizontal-2-instances
) else (
    echo ⚠️  Usando .env existente
)

echo.
echo 🚀 Iniciando instancias...
echo.

start "Instance 1/2" cmd /k "set INSTANCE_ID=1 && set TOTAL_INSTANCES=2 && set CONCURRENCY=20 && set METRICS_PORT=3000 && node index.js"
timeout /t 2 /nobreak >nul

start "Instance 2/2" cmd /k "set INSTANCE_ID=2 && set TOTAL_INSTANCES=2 && set CONCURRENCY=20 && set METRICS_PORT=3001 && node index.js"

echo.
echo ✅ 2 instancias iniciadas
echo.
echo 📊 Métricas:
echo    Instance 1: http://localhost:3000/metrics
echo    Instance 2: http://localhost:3001/metrics
echo.
echo 📈 Throughput esperado: 480 docs/min (2 × 240)
echo.
pause
