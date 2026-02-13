# 🧵 Arquitectura Asíncrona: ¿Cómo se Afectan los Procesos?

## 🎯 Pregunta: ¿Son Independientes?

**Respuesta:** NO son completamente independientes, aunque sean asíncronos.

## 🏗️ Arquitectura de Node.js

### Event Loop (1 solo thread)
```
┌───────────────────────────┐
│   Event Loop (Main Thread) │
│                           │
│  ┌─────────────────────┐  │
│  │ JavaScript Code     │  │
│  │ - Callbacks         │  │
│  │ - Promises          │  │
│  │ - async/await       │  │
│  └─────────────────────┘  │
└───────────────────────────┘
         │
         ├─────────────────────┐
         │                     │
         ▼                     ▼
┌──────────────────┐  ┌──────────────────┐
│  Thread Pool     │  │  Network I/O     │
│  (libuv)         │  │  (Kernel)        │
│                  │  │                  │
│  [Thread 1]      │  │  [Socket 1]      │
│  [Thread 2]      │  │  [Socket 2]      │
│  [Thread 3]      │  │  [Socket 3]      │
│  [Thread 4]      │  │  [Socket N...]   │
│                  │  │                  │
│  File I/O        │  │  HTTP Requests   │
│  Crypto          │  │  TCP/UDP         │
│  Compression     │  │                  │
└──────────────────┘  └──────────────────┘
```

## 🔄 Flujo de tu Script

### Paso a Paso
```javascript
// CONCURRENCY = 40 tareas en paralelo

for (const doc of cursor) {
  limit(async () => {  // ← p-limit controla concurrencia
    
    // PASO 1: Lectura de archivos (Disk I/O)
    const xml = await leerBase64Seguro(xmlSource)
    // ↓ Va al Thread Pool (4 threads)
    // ↓ Si pool lleno → ESPERA en cola
    // ↓ Latencia: 16ms (normal) o 38ms (saturado)
    
    const pdf = await leerBase64Seguro(pdfSource)
    // ↓ Mismo proceso
    
    // PASO 2: Llamada al API (Network I/O)
    await enviarAPI(endpoint, payload)
    // ↓ Va al Kernel (sockets)
    // ↓ Si red saturada → Timeouts
    // ↓ Latencia: 2000ms (normal) o 10000ms (timeout)
    
    // PASO 3: Registro en BD (Network I/O)
    await registrarBulk(historyCol, data)
    // ↓ Mismo proceso que API
  })
}
```

## 🚨 Puntos de Contención

### 1. Thread Pool (4 threads por defecto)

**Con CONCURRENCY=30:**
```
Tareas activas: 30
Operaciones I/O simultáneas: ~60 (2 archivos por doc)
Thread Pool: 4 threads

Cola de espera: 60 - 4 = 56 operaciones esperando
Tiempo de espera: Bajo (threads se liberan rápido)
```

**Con CONCURRENCY=40:**
```
Tareas activas: 40
Operaciones I/O simultáneas: ~80 (2 archivos por doc)
Thread Pool: 4 threads

Cola de espera: 80 - 4 = 76 operaciones esperando
Tiempo de espera: ALTO (cola larga)
```

**Resultado:** Latencia de lectura sube de 16ms a 38ms

### 2. Disco Físico

**Ancho de banda limitado:**
```
HDD típico: ~100 MB/s
SSD SATA: ~500 MB/s
SSD NVMe: ~3000 MB/s

Con 40 tareas leyendo simultáneamente:
- Más seeks (movimientos del cabezal en HDD)
- Más contención en el controlador
- Cache del disco se satura
```

**Resultado:** Cada lectura tarda más

### 3. Red (API Calls)

**Conexiones TCP limitadas:**
```
Con CONCURRENCY=40:
- 40 conexiones HTTP simultáneas
- Si el API tiene rate limiting → Rechazos
- Si el servidor API está saturado → Timeouts
- Si tu red tiene límite de ancho de banda → Lentitud
```

**Resultado:** 29% de timeouts

## 📊 Cómo se Afectan Mutuamente

### Efecto Cascada

```
CONCURRENCY ↑
    │
    ├─→ Más lecturas de disco simultáneas
    │   └─→ Thread Pool saturado
    │       └─→ Latencia de lectura ↑ (16ms → 38ms)
    │
    ├─→ Más llamadas al API simultáneas
    │   └─→ Red saturada / API saturado
    │       └─→ Timeouts ↑ (10% → 29%)
    │
    └─→ Event Loop más ocupado
        └─→ Callbacks tardan más en ejecutarse
            └─→ Latencia general ↑
```

### Competencia por Recursos

```
┌─────────────────────────────────────┐
│         Event Loop (1 thread)       │
│                                     │
│  Tarea 1: Esperando disco...       │
│  Tarea 2: Esperando API...         │
│  Tarea 3: Esperando disco...       │
│  ...                               │
│  Tarea 40: Esperando API...        │
│                                     │
│  ↓ Todas compiten por:             │
│  - Thread Pool (4 threads)         │
│  - Disco (1 físico)                │
│  - Red (ancho de banda limitado)  │
└─────────────────────────────────────┘
```

## 🔬 Experimento: Aumentar Thread Pool

Puedes aumentar el thread pool:

```javascript
// Al inicio de index.js
process.env.UV_THREADPOOL_SIZE = 8  // Default: 4
```

**Efecto esperado:**
```
Thread Pool: 4 → 8 threads
Latencia lectura: 38ms → 20-25ms
Throughput: +30-50%
```

**Pero cuidado:**
- Más threads = más memoria
- Si el disco es el límite, no ayudará mucho
- HDD: Máximo 6-8 threads útiles
- SSD: Hasta 16 threads útiles

## 💡 Soluciones por Tipo de Cuello de Botella

### Si el problema es Thread Pool:
```javascript
process.env.UV_THREADPOOL_SIZE = 8
```

### Si el problema es Disco:
```env
CONCURRENCY=30  # Reducir
# O usar SSD
```

### Si el problema es API:
```env
API_TIMEOUT=15000  # Más tiempo
MAX_RETRIES=3  # Menos reintentos
```

### Si el problema es Event Loop:
```env
USE_FILE_WORKERS=true  # Workers en threads separados
```

## 🎯 Configuración Óptima por Hardware

### HDD + 4 cores
```env
CONCURRENCY=25
UV_THREADPOOL_SIZE=6
```

### SSD + 4 cores
```env
CONCURRENCY=35
UV_THREADPOOL_SIZE=8
```

### SSD + 8+ cores
```env
CONCURRENCY=50
UV_THREADPOOL_SIZE=12
USE_FILE_WORKERS=true
```

## 📈 Gráfica de Rendimiento

```
Throughput
    │
400 │                    ╱─────  (SSD + Workers)
    │                  ╱
300 │              ╱───
    │          ╱───
200 │      ╱───
    │  ╱───
100 │──
    └─────────────────────────────────
      10  20  30  40  50  60  70  CONCURRENCY
      
      ↑ Óptimo sin workers (30-35)
                    ↑ Óptimo con workers (50-60)
```

## ✅ Conclusión

**SÍ se afectan mutuamente** porque:

1. **Comparten el Event Loop** (1 thread)
2. **Comparten el Thread Pool** (4 threads por defecto)
3. **Comparten recursos físicos** (disco, red, CPU)

**Aumentar CONCURRENCY:**
- ✅ Más throughput (hasta cierto punto)
- ❌ Más contención de recursos
- ❌ Latencias individuales aumentan
- ❌ Puede causar más timeouts

**Balance óptimo:** Depende de tu hardware y del API externo.
