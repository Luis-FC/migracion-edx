# Script PowerShell para iniciar 6 instancias en paralelo

Write-Host ""
Write-Host "╔════════════════════════════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║        🚀 ESCALAMIENTO HORIZONTAL - 6 INSTANCIAS               ║" -ForegroundColor Cyan
Write-Host "╚════════════════════════════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""
Write-Host "📊 Configuración:" -ForegroundColor Yellow
Write-Host "   Instancias: 6"
Write-Host "   CONCURRENCY por instancia: 8"
Write-Host "   Total requests simultáneos: 48"
Write-Host ""
Write-Host "⚠️  IMPORTANTE:" -ForegroundColor Yellow
Write-Host "   Verifica que el API pueda manejar 48 requests simultáneos"
Write-Host ""
Write-Host "🚀 Iniciando instancias..." -ForegroundColor Green
Write-Host ""

# Cargar configuración
if (Test-Path .env.horizontal-6-instances) {
    Copy-Item .env.horizontal-6-instances .env -Force
    Write-Host "✅ Configuración cargada" -ForegroundColor Green
}

# Iniciar 6 instancias
for ($i = 1; $i -le 6; $i++) {
    $port = 3000 + $i - 1
    Start-Process powershell -ArgumentList "-NoExit", "-Command", `
        "`$env:INSTANCE_ID='$i'; `$env:TOTAL_INSTANCES='6'; `$env:CONCURRENCY='8'; `$env:METRICS_PORT='$port'; node index.js"
    
    Start-Sleep -Seconds 2
}

Write-Host ""
Write-Host "✅ 6 instancias iniciadas" -ForegroundColor Green
Write-Host ""
Write-Host "📊 Métricas:" -ForegroundColor Yellow
for ($i = 0; $i -lt 6; $i++) {
    $port = 3000 + $i
    Write-Host "   Instance $($i+1): http://localhost:$port/metrics"
}
Write-Host ""
Write-Host "📈 Throughput esperado: 720 docs/min (6 × 120)" -ForegroundColor Cyan
Write-Host ""
