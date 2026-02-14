# Script PowerShell para iniciar 2 instancias en paralelo

Write-Host ""
Write-Host "╔════════════════════════════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║        🚀 ESCALAMIENTO HORIZONTAL - 2 INSTANCIAS               ║" -ForegroundColor Cyan
Write-Host "╚════════════════════════════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""
Write-Host "📊 Configuración:" -ForegroundColor Yellow
Write-Host "   Instancias: 2"
Write-Host "   CONCURRENCY por instancia: 20"
Write-Host "   Total requests simultáneos: 40"
Write-Host ""

# Cargar configuración
if (Test-Path .env.horizontal-2-instances) {
    Copy-Item .env.horizontal-2-instances .env -Force
    Write-Host "✅ Configuración cargada desde .env.horizontal-2-instances" -ForegroundColor Green
} else {
    Write-Host "⚠️  Usando .env existente" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "🚀 Iniciando instancias..." -ForegroundColor Green
Write-Host ""

# Iniciar instancia 1
Start-Process powershell -ArgumentList "-NoExit", "-Command", `
    "`$env:INSTANCE_ID='1'; `$env:TOTAL_INSTANCES='2'; `$env:CONCURRENCY='20'; `$env:METRICS_PORT='3000'; node index.js" `
    -WindowStyle Normal

Start-Sleep -Seconds 2

# Iniciar instancia 2
Start-Process powershell -ArgumentList "-NoExit", "-Command", `
    "`$env:INSTANCE_ID='2'; `$env:TOTAL_INSTANCES='2'; `$env:CONCURRENCY='20'; `$env:METRICS_PORT='3001'; node index.js" `
    -WindowStyle Normal

Write-Host ""
Write-Host "✅ 2 instancias iniciadas en ventanas separadas" -ForegroundColor Green
Write-Host ""
Write-Host "📊 Métricas:" -ForegroundColor Yellow
Write-Host "   Instance 1: http://localhost:3000/metrics"
Write-Host "   Instance 2: http://localhost:3001/metrics"
Write-Host ""
Write-Host "📈 Throughput esperado: 480 docs/min (2 × 240)" -ForegroundColor Cyan
Write-Host ""
Write-Host "⏹️  Para detener: Cierra cada ventana o presiona Ctrl+C" -ForegroundColor Yellow
Write-Host ""
