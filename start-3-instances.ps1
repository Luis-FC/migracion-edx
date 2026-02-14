# Script PowerShell para iniciar 3 instancias en paralelo

Write-Host ""
Write-Host "╔════════════════════════════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║        🚀 ESCALAMIENTO HORIZONTAL - 3 INSTANCIAS               ║" -ForegroundColor Cyan
Write-Host "╚════════════════════════════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""
Write-Host "📊 Configuración:" -ForegroundColor Yellow
Write-Host "   Instancias: 3"
Write-Host "   CONCURRENCY por instancia: 13"
Write-Host "   Total requests simultáneos: 39"
Write-Host ""
Write-Host "🚀 Iniciando instancias..." -ForegroundColor Green
Write-Host ""

# Iniciar instancia 1
Start-Process powershell -ArgumentList "-NoExit", "-Command", `
    "`$env:INSTANCE_ID='1'; `$env:TOTAL_INSTANCES='3'; `$env:CONCURRENCY='13'; `$env:METRICS_PORT='3000'; node index.js"

Start-Sleep -Seconds 2

# Iniciar instancia 2
Start-Process powershell -ArgumentList "-NoExit", "-Command", `
    "`$env:INSTANCE_ID='2'; `$env:TOTAL_INSTANCES='3'; `$env:CONCURRENCY='13'; `$env:METRICS_PORT='3001'; node index.js"

Start-Sleep -Seconds 2

# Iniciar instancia 3
Start-Process powershell -ArgumentList "-NoExit", "-Command", `
    "`$env:INSTANCE_ID='3'; `$env:TOTAL_INSTANCES='3'; `$env:CONCURRENCY='13'; `$env:METRICS_PORT='3002'; node index.js"

Write-Host ""
Write-Host "✅ 3 instancias iniciadas" -ForegroundColor Green
Write-Host ""
Write-Host "📊 Métricas:" -ForegroundColor Yellow
Write-Host "   Instance 1: http://localhost:3000/metrics"
Write-Host "   Instance 2: http://localhost:3001/metrics"
Write-Host "   Instance 3: http://localhost:3002/metrics"
Write-Host ""
Write-Host "📈 Throughput esperado: 540 docs/min (3 × 180)" -ForegroundColor Cyan
Write-Host ""
