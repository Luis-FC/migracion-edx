# Rate Limiter del API

Sistema de control de tasa de requests para proteger el API de sobrecarga.

---

## ¿Qué es el Rate Limiter?

El rate limiter controla cuántos requests se pueden enviar al API por minuto. Si se alcanza el límite, el sistema espera automáticamente antes de enviar más requests.

---

## Configuración

### Variable de Entorno

```bash
API_RATE_LIMIT=30  # Máximo 30 requests por minuto
API_RATE_LIMIT=0   # Sin límite (desactivado)
```

### Archivos .env Preconfigurados

- `.env.ultra-lectura`: `API_RATE_LIMIT=30`
- `.env.horizontal-2-instances`: `API_RATE_LIMIT=30`
- `.env.horizontal-6-instances`: `API_RATE_LIMIT=30`

---

## Cómo Funciona

### Sliding Window

El rate limiter usa una ventana deslizante de 60 segundos:

```
Tiempo:  0s -------- 30s -------- 60s -------- 90s
         |           |            |            |
Req 1-30 ✅          |            |            |
         |           Req 31 ⏳    |            |
         |           (espera)     |            |
         |           |            Req 31 ✅    |
```

### Ejemplo con Límite de 30 req/min

1. **Requests 1-30**: Se envían inmediatamente
2. **Request 31**: Sistema detecta que se alcanzó el límite
3. **Espera**: Calcula cuánto tiempo falta para que el request más antiguo salga de la ventana
4. **Continúa**: Después de esperar, envía el request 31

---

## Logs

### Cuando se activa el rate limiter:

```
⏳ [RATE LIMIT] Esperando 15s (30/30 requests en ventana)
```

### Al iniciar el sistema:

```
✅ Configuración cargada correctamente
   Concurrencia: 40
   Batch size: 100
   Cursor batch: 400
   Bulk size: 500
   ⏱️  Rate limit: 30 requests/min
```

---

## Cálculo de Throughput con Rate Limit

### Fórmula

```
Throughput máximo = API_RATE_LIMIT requests/min
```

### Ejemplos

| API_RATE_LIMIT | Throughput Máximo |
|----------------|-------------------|
| 30             | 30 docs/min       |
| 60             | 60 docs/min       |
| 120            | 120 docs/min      |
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
- Máximo: 30 docs/min
- CONCURRENCY no importa si rate limit es más restrictivo

### Configuración Óptima

Para aprovechar el rate limit sin desperdiciar recursos:

```bash
# Si API_RATE_LIMIT=30 y latencia promedio=4s
# Concurrencia óptima = (30 requests/min × 4s) / 60s = 2

CONCURRENCY=5  # Un poco más para manejar variabilidad
API_RATE_LIMIT=30
```

---

## Múltiples Instancias

### Importante

Cada instancia tiene su propio rate limiter independiente.

### Ejemplo con 2 Instancias

```bash
# Instancia 1
API_RATE_LIMIT=30  # 30 req/min

# Instancia 2
API_RATE_LIMIT=30  # 30 req/min

# Total al API: 60 req/min
```

### Configuración Recomendada

Si el API tiene un límite global de 60 req/min y usas 2 instancias:

```bash
# Cada instancia
API_RATE_LIMIT=30  # 30 × 2 = 60 req/min total
```

Si usas 6 instancias:

```bash
# Cada instancia
API_RATE_LIMIT=10  # 10 × 6 = 60 req/min total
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
⏳ [RATE LIMIT] Esperando 15s (30/30 requests en ventana)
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
CONCURRENCY=5
```

Garantiza que nunca se envíen más de 30 requests por minuto.

### 2. Cumplir con Límites del Proveedor

Si el API tiene un límite de 100 req/min:

```bash
API_RATE_LIMIT=90  # Dejar margen de seguridad
```

### 3. Desarrollo/Testing

```bash
API_RATE_LIMIT=5  # Muy bajo para testing
```

### 4. Producción sin Límites

```bash
API_RATE_LIMIT=0  # Máxima velocidad
```

---

## Troubleshooting

### El sistema es muy lento

Si ves muchos logs de rate limiting:

```
⏳ [RATE LIMIT] Esperando 45s (30/30 requests en ventana)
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
3. El throughput actual es menor al límite
