# 📊 Servidor de Métricas Prometheus

## ¿Qué es?

El script expone métricas en formato Prometheus en `http://localhost:3000/metrics` que pueden ser consumidas por herramientas de monitoreo como Grafana.

## ¿Debo usarlo?

### ✅ SÍ, si:
- Tienes Grafana o Prometheus configurado
- Quieres dashboards visuales en tiempo real
- Necesitas alertas automáticas (ej: si timeouts > 10%)
- Quieres análisis histórico de rendimiento
- Trabajas en equipo y quieren ver métricas compartidas

### ❌ NO, si:
- Solo ejecutas el script ocasionalmente
- Los logs en consola son suficientes
- No tienes Grafana/Prometheus
- Quieres simplicidad máxima

## Configuración

### Mantener Activado (Default)
No hagas nada, está activado por defecto.

### Desactivar
Agrega a tu `.env`:
```env
ENABLE_METRICS_SERVER=false
```

### Cambiar Puerto
```env
METRICS_PORT=8080
```

## Métricas Disponibles

### Contadores
- `docs_processed_total` - Total de documentos procesados
- `docs_sent_total` - Documentos enviados exitosamente
- `docs_failed_total` - Documentos fallidos

### Histogramas
- `api_latency_ms` - Latencia total del API (con reintentos)
- `api_call_latency_ms` - Latencia por llamada individual (sin reintentos)
- `file_read_latency_ms` - Latencia de lectura de archivos
- `doc_processing_latency_ms` - Latencia total por documento

### Gauges
- `docs_in_progress` - Documentos siendo procesados ahora

## Ejemplo de Uso con Grafana

### 1. Instalar Prometheus
```bash
# Docker
docker run -p 9090:9090 prom/prometheus
```

### 2. Configurar prometheus.yml
```yaml
scrape_configs:
  - job_name: 'migracion-facturas'
    static_configs:
      - targets: ['localhost:3000']
```

### 3. Instalar Grafana
```bash
# Docker
docker run -p 3001:3000 grafana/grafana
```

### 4. Crear Dashboard
- Agregar Prometheus como data source
- Crear gráficas con las métricas disponibles

## Queries Útiles

### Throughput
```promql
rate(docs_processed_total[5m]) * 60
```

### Tasa de Éxito
```promql
rate(docs_sent_total[5m]) / rate(docs_processed_total[5m]) * 100
```

### Latencia Promedio API
```promql
rate(api_latency_ms_sum[5m]) / rate(api_latency_ms_count[5m])
```

### Documentos en Proceso
```promql
docs_in_progress
```

## Impacto en Rendimiento

**Mínimo:**
- CPU: <1%
- Memoria: ~5MB
- Red: Solo cuando se consulta `/metrics`

## Recomendación

**Déjalo activado** a menos que:
1. Necesites el puerto 3000
2. Estés 100% seguro que nunca usarás Grafana
3. Cada MB de memoria cuente

**Razón:** No molesta, no afecta rendimiento, y si algún día necesitas dashboards o alertas, ya está listo.
