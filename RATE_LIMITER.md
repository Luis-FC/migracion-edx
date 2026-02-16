# Rate Limiter del API

Sistema de control de tasa de requests para proteger el API de sobrecarga.

---

## ¿Qué es el Rate Limiter?

El rate limiter controla cuántos requests se pueden enviar al API por segundo. Si se alcanza el límite, el sistema espera automáticamente antes de enviar más requests.

---

## Configuración

### Variable de Entorno

```bash
API_RATE_LIMIT=30  # Máximo 30 requests por segundo
API_RATE_LIMIT=0   # Sin límite (desactivado)
```

### Archivos .env Preconfigurados

- `.env.ultra-lectura`: `API_RATE_LIMIT=30`
- `.env.horizontal-2-instances`: `API_RATE_LIMIT=30`
- `.env.horizontal-6-instances`: `API_RATE_LIMIT=30`

---

## Cómo Funciona

### Sliding Window

El rate limiter usa una ventana deslizante de 1 segundo:

```
Tiempo:  0ms ------- 500ms ------- 1000ms ------ 1500ms
         |           |             |             |
Req 1-30 ✅          |             |             |
         |           Req 31 ⏳     |             |
         |           (espera)      |             |
         |           |             Req 31 ✅     |
```

### Ejemplo con Límite de 30 req/segundo

1. **Requests 1-30**: Se envían inmediatamente en el primer segundo
2. **Request 31**: Sistema detecta que se alcanzó el límite
3. **Espera**: Calcula cuánto tiempo falta para que el request más antiguo salga de la ventana (máximo 1000ms)
4. **Continúa**: Después de esperar, envía el request 31

---

## Logs

### Cuando se activa el rate limiter:

```
⏳ [RATE LIMIT] Esperando 250ms (30/30 requests en ventana de 1000ms)
```

### Al iniciar el sistema:

```
✅ Configuración cargada correctamente
   Concurrencia: 40
   Batch size: 100
   Cursor batch: 400
   Bulk size: 500
   ⏱️  Rate limit: 30 requests/segundo
```

---

## Cálculo de Throughput con Rate Limit

### Fórmula

```
Throughput máximo = API_RATE_LIMIT × 60 requests/min
```

### Ejemplos

| API_RATE_LIMIT | Throughput Máximo |
|----------------|-------------------|
| 30             | 1,800 docs/min    |
| 50             | 3,000 docs/min    |
| 100            | 6,000 docs/min    |
| 0 (sin límite) | Limitado por API  |

---

## Relación con CONCURRENCY

El rate limiter y CONCURRENCY trabajan juntos:

### Sin Rate Limit (API_RATE_LIMIT=0)

```bash
CONCURRENCY=40
API_RATE_LIMIT=0
```

- Throughput limitado por latencia del API
- Con latencia de 4s: ~600 docs/min teóricos
- En práctica: ~280-350 docs/min

### Con Rate Limit (API_RATE_LIMIT=30)

```bash
CONCURRENCY=40
API_RATE_LIMIT=30
```

- Throughput limitado por rate limit
- Máximo: 1,800 docs/min (30 req/s × 60s)
- CONCURRENCY debe ser suficiente para mantener el rate

### Configuración Óptima

Para aprovechar el rate limit sin desperdiciar recursos:

```bash
# Si API_RATE_LIMIT=30 y latencia promedio=4s
# Concurrencia óptima = 30 req/s × 4s = 120

CONCURRENCY=120  # Para mantener 30 req/s con latencia de 4s
API_RATE_LIMIT=30
```

---

## Múltiples Instancias

### Importante

Cada instancia tiene su propio rate limiter independiente.

### Ejemplo con 2 Instancias

```bash
# Instancia 1
API_RATE_LIMIT=30  # 30 req/s

# Instancia 2
API_RATE_LIMIT=30  # 30 req/s

# Total al API: 60 req/s (3,600 req/min)
```

### Configuración Recomendada

Si el API tiene un límite global de 60 req/s y usas 2 instancias:

```bash
# Cada instancia
API_RATE_LIMIT=30  # 30 × 2 = 60 req/s total
```

Si usas 6 instancias:

```bash
# Cada instancia
API_RATE_LIMIT=10  # 10 × 6 = 60 req/s total
```

---

## Desactivar Rate Limiter

Para desactivar completamente:

```bash
API_RATE_LIMIT=0
```

O eliminar la variable del .env (default es 0).

---

## Monitoreo

### Ver estadísticas en tiempo real

El rate limiter registra en logs cuando está activo:

```
⏳ [RATE LIMIT] Esperando 250ms (30/30 requests en ventana de 1000ms)
```

### Métricas

El sistema continúa reportando métricas normales:
- `docs_sent_total`
- `api_latency_seconds`
- Throughput en logs cada 5 minutos

---

## Casos de Uso

### 1. Proteger API de Sobrecarga

```bash
API_RATE_LIMIT=30
CONCURRENCY=120
```

Garantiza que nunca se envíen más de 30 requests por segundo.

### 2. Cumplir con Límites del Proveedor

Si el API tiene un límite de 100 req/s:

```bash
API_RATE_LIMIT=90  # Dejar margen de seguridad
CONCURRENCY=360    # 90 × 4s latencia
```

### 3. Desarrollo/Testing

```bash
API_RATE_LIMIT=5   # Muy bajo para testing
CONCURRENCY=20
```

### 4. Producción sin Límites

```bash
API_RATE_LIMIT=0   # Máxima velocidad
CONCURRENCY=40
```

---

## Throughput Esperado

Con `API_RATE_LIMIT=30`:

| Latencia API | CONCURRENCY Óptima | Throughput Máximo |
|--------------|-------------------|-------------------|
| 2s           | 60                | 1,800 docs/min    |
| 4s           | 120               | 1,800 docs/min    |
| 6s           | 180               | 1,800 docs/min    |

El throughput siempre será 1,800 docs/min (30 req/s × 60s) independientemente de la latencia, siempre que CONCURRENCY sea suficiente.

---

## Troubleshooting

### El sistema es muy lento

Si ves muchos logs de rate limiting:

```
⏳ [RATE LIMIT] Esperando 800ms (30/30 requests en ventana de 1000ms)
```

**Solución**: Aumentar `API_RATE_LIMIT` o desactivarlo (`API_RATE_LIMIT=0`)

### Quiero más throughput

1. Aumentar `API_RATE_LIMIT`
2. Agregar más instancias
3. Optimizar el API para reducir latencia

### Rate limit no se activa

Verifica:
1. `API_RATE_LIMIT` está configurado en .env
2. El valor es mayor a 0
3. El throughput actual es menor al límite (30 req/s = 1,800 req/min)
