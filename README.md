# Migración de Facturas - MongoDB a API REST

Sistema optimizado para migrar facturas desde 180 bases de datos MongoDB hacia una API REST, con soporte para escalamiento horizontal.

## Características

- **Ultra-lectura optimizada**: Pool de 8 workers, cache LRU, lectura paralela XML+PDF
- **Escalamiento horizontal**: Soporte para múltiples instancias procesando en paralelo
- **Métricas en tiempo real**: Prometheus metrics en `http://localhost:3000/metrics`
- **Timeout dinámico**: Ajuste automático basado en tamaño del payload
- **Circuit breaker**: Protección contra APIs zombies

## Inicio Rápido

### 1. Instalar dependencias

```bash
npm install
```

### 2. Configurar variables de entorno

Copia el archivo de ejemplo y configura tus variables:

```bash
copy .env.example .env
```

Luego edita el archivo `.env` con tus credenciales y configuración.

### 3. Ejecutar

**Una sola instancia:**
```bash
node index.js
```

**Múltiples instancias:**
```powershell
# 2 instancias
.\start-2-instances.ps1

# 3 instancias
.\start-3-instances.ps1

# 6 instancias
.\start-6-instances.ps1
```

## Configuración

### Configuración básica (una instancia)
- Concurrencia: 30-40
- Pool de workers: 8
- Cache: 5000 archivos
- Throughput esperado: ~280-350 docs/min

### Configuración para múltiples instancias
Para ejecutar múltiples instancias en paralelo, configura:
- `INSTANCE_ID`: ID único de la instancia (1, 2, 3, etc.)
- `TOTAL_INSTANCES`: Total de instancias ejecutándose
- `CONCURRENCY`: 20-30 por instancia
- Throughput esperado: ~120-150 docs/min por instancia

## Estructura del Proyecto

```
├── src/
│   ├── api.js           # Cliente API con timeout dinámico
│   ├── config.js        # Configuración y validación
│   ├── db.js            # Operaciones MongoDB
│   ├── filePool.js      # Pool de workers para lectura
│   ├── fileWorker.js    # Worker thread para archivos
│   ├── helper.js        # Lectura optimizada de archivos
│   ├── logger.js        # Sistema de logs
│   ├── metrics.js       # Métricas Prometheus
│   ├── processor.js     # Procesamiento de documentos
│   └── stats.js         # Estadísticas MongoDB
├── test/
│   └── verify-job-fields.js  # Verificar job_id en MongoDB
├── index.js             # Punto de entrada principal
└── start-*.ps1/bat      # Scripts para múltiples instancias
```

## Documentación Adicional

Para más información sobre características específicas, consulta los scripts de prueba en la carpeta `test/`.

## Métricas y Monitoreo

El sistema expone métricas en formato Prometheus:

```bash
curl http://localhost:3000/metrics
```

Métricas disponibles:
- `docs_processed_total` - Total de documentos procesados
- `docs_sent_total` - Documentos enviados exitosamente
- `docs_failed_total` - Documentos fallidos
- `api_latency_seconds` - Latencia del API
- `file_read_latency_seconds` - Latencia de lectura de archivos

## Logs

Los logs muestran en tiempo real:
- Throughput (docs/min) del API y lectura de archivos
- Latencias (min/avg/max)
- Timeouts y errores
- Progreso por RFC
- Identificación del cuello de botella

## Scripts de Utilidad

### Verificar job_id en MongoDB
```bash
node test/verify-job-fields.js
```

### Analizar errores de validación
```bash
node test/analyze-validation-errors.js --sample=10
```

### Verificar duplicados en history
```bash
node test/check-history-duplicates.js
```

### Buscar duplicados en sources
```bash
node test/find-duplicates.js
```

## Variables de Entorno Principales

```bash
# MongoDB
MONGO_URI=mongodb://localhost:27017

# API
API_URL=https://api.example.com/
API_KEY=your-api-key
API_TIMEOUT=30000

# Concurrencia
CONCURRENCY=40
BATCH_SIZE=100

# Lectura de archivos
FILE_WORKER_POOL_SIZE=8
FILE_CACHE_SIZE=5000
USE_FILE_WORKERS=true

# Escalamiento horizontal
INSTANCE_ID=1
TOTAL_INSTANCES=1
```

## Troubleshooting

### Error de encoding en XML
Si ves errores como "utf-8 codec can't decode byte", el sistema ahora maneja automáticamente diferentes encodings (UTF-8, ISO-8859-1, Windows-1252).

### Timeouts frecuentes
Ajusta `API_TIMEOUT` o reduce `CONCURRENCY` en el archivo `.env`.

### Lectura lenta
Verifica que `USE_FILE_WORKERS=true` y `FILE_WORKER_POOL_SIZE=8` estén configurados.

## Rendimiento

Con la configuración actual:
- **Lectura de archivos**: 500-800 archivos/min (NO es cuello de botella)
- **API**: 280-350 docs/min por instancia (cuello de botella principal)
- **MongoDB**: 2,700+ docs/min (NO es cuello de botella)

Para aumentar throughput: escalar horizontalmente con múltiples instancias.
