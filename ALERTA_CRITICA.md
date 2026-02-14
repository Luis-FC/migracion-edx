# 🚨 ALERTA CRÍTICA: API Colapsado

## ⚠️ Situación

El API se degradó severamente al aumentar la concurrencia de 50 a 60.

## 📊 Evidencia

### Comparación de Pruebas

| Métrica | CONCURRENCY=50 | CONCURRENCY=60 | Cambio |
|---------|----------------|----------------|--------|
| Latencia API | 6.6s | 14.7s | +122% 🔴 |
| Timeouts | 19% | 35% | +84% 🔴 |
| Throughput | 252 docs/min | 147 docs/min | -42% 🔴 |

### Gráfica de Degradación

```
Latencia API (segundos)
    │
 15 │                    ████████
    │                    ████████
 10 │                    ████████
    │        ████████    ████████
  5 │        ████████    ████████
    │        ████████    ████████
  0 └────────────────────────────
         CONC=50      CONC=60
```

## 🔍 Diagnóstico

### El API NO puede manejar >50 requests simultáneos

**Síntomas:**
1. Latencia se duplica (6.6s → 14.7s)
2. Timeouts casi se duplican (19% → 35%)
3. Throughput cae 42% (252 → 147 docs/min)

**Posibles Causas:**

### 1. Servidor del API Saturado
- CPU al 100%
- Memoria agotada
- Disco I/O saturado
- Thread pool agotado

### 2. Rate Limiting
- El API tiene límite de requests simultáneos
- Rechaza o ralentiza requests adicionales

### 3. Base de Datos del API Saturada
- Conexiones agotadas
- Queries lentas
- Locks/deadlocks

### 4. Procesamiento Pesado
- OCR de documentos
- Validación de XMLs
- Procesamiento de PDFs
- Sin paralelización

## 🎯 Acciones Inmediatas

### 1. REDUCIR Concurrencia (AHORA)

```bash
cp .env.conservador .env
node index.js
```

Esto reduce `CONCURRENCY` a 30 (la mitad).

### 2. Contactar Equipo del API (URGENTE)

**Asunto:** API colapsando con >50 requests simultáneos

**Mensaje:**
```
Hola,

Estamos experimentando degradación severa del API:

PRUEBA 1 (50 requests simultáneos):
- Latencia: 6.6 segundos
- Timeouts: 19%
- Throughput: 252 docs/min

PRUEBA 2 (60 requests simultáneos):
- Latencia: 14.7 segundos (+122%)
- Timeouts: 35% (+84%)
- Throughput: 147 docs/min (-42%)

El API colapsa con más de 50 requests simultáneos.

¿Pueden investigar?
- ¿Recursos del servidor (CPU, RAM)?
- ¿Hay rate limiting?
- ¿Base de datos saturada?
- ¿Procesamiento pesado sin paralelizar?

Necesitamos procesar 2000 docs/min pero solo logramos 147.

Gracias.
```

### 3. Monitorear el Servidor del API

Si tienes acceso, verifica:
```bash
# CPU
top

# Memoria
free -h

# Disco I/O
iostat -x 1

# Conexiones
netstat -an | grep :8000 | wc -l
```

## 📈 Proyección

### Con Configuración Actual (CONCURRENCY=60)
```
Throughput: 147 docs/min
Tiempo para 76,777 docs: 8.7 horas
Timeouts: 35%
```

### Con Configuración Conservadora (CONCURRENCY=30)
```
Throughput esperado: 200-220 docs/min
Tiempo para 76,777 docs: 5.8-6.4 horas
Timeouts esperados: 15-20%
```

### Con API Optimizado (Latencia 1s)
```
Throughput potencial: 1,500-2,000 docs/min
Tiempo para 76,777 docs: 38-51 minutos
Timeouts: <5%
```

## 🔬 Tests Adicionales

### Test 1: Encontrar Límite Exacto

Prueba con diferentes concurrencias:
```bash
CONCURRENCY=20 → Observa latencia
CONCURRENCY=30 → Observa latencia
CONCURRENCY=40 → Observa latencia
CONCURRENCY=50 → Observa latencia
```

Encuentra el punto donde la latencia empieza a dispararse.

### Test 2: Verificar si es Rate Limiting

```bash
# Prueba con 2 instancias del script en paralelo
# Cada una con CONCURRENCY=25 (total 50)

# Si funciona mejor → No es rate limiting
# Si funciona igual de mal → Es rate limiting
```

### Test 3: Verificar Hora del Día

```bash
# Prueba en diferentes horarios
# Si mejora en la noche → Servidor compartido saturado
# Si siempre igual → Problema del API
```

## 💡 Soluciones Potenciales

### Corto Plazo (Hoy)
1. Usar `CONCURRENCY=30`
2. Aumentar timeouts
3. Aceptar throughput de 200-220 docs/min

### Medio Plazo (Esta Semana)
1. Optimizar el API (si tienes control)
2. Escalar servidor del API (más CPU/RAM)
3. Implementar caché en el API

### Largo Plazo (Este Mes)
1. Múltiples instancias del API
2. Load balancer
3. Procesamiento asíncrono (queue)
4. Optimizar base de datos del API

## ⚠️ Advertencia

**NO aumentes CONCURRENCY más allá de 50** hasta que el API sea optimizado.

Aumentar concurrencia solo empeora las cosas:
- Más latencia
- Más timeouts
- Menos throughput
- Más carga en el servidor

## 📞 Contactos

**Equipo del API:** [Agregar contacto]
**DevOps:** [Agregar contacto]
**Manager:** [Agregar contacto]

---

**Fecha:** 2026-02-13 19:09
**Severidad:** CRÍTICA
**Impacto:** Throughput cayó 42%
**Acción:** Reducir CONCURRENCY y contactar equipo del API
