# 🔍 Diagnóstico: ¿Dónde está el Cuello de Botella?

## 🎯 Tu Situación

```
API puede manejar: 2,000 req/min
Estás logrando: ~223 req/min
Diferencia: 9x menos de lo esperado 🔴
```

**Pregunta:** ¿Es el API, la lectura de archivos, o MongoDB?

## 🔬 Método de Diagnóstico

### Paso 1: Ejecutar Benchmark Extremo

```bash
# Respaldar configuración actual
cp .env .env.backup

# Usar configuración de benchmark
cp .env.benchmark .env

# Ejecutar por 10-15 minutos
node index.js
```

### Paso 2: Analizar los Logs

Después de 10-15 minutos, busca en los logs:

```
🔍 ===== ANÁLISIS DE RENDIMIENTO =====
```

## 📊 Interpretación de Resultados

### Escenario A: "LECTURA DE ARCHIVOS es el cuello de botella"

```
Capacidad lectura: 300 docs/min
Capacidad API: 800 docs/min
```

**Diagnóstico:** La lectura de archivos es el problema

**Soluciones:**
1. Verifica que uses SSD (no HDD)
2. Aumenta `FILE_WORKER_POOL_SIZE` a 12
3. Verifica que `USE_FILE_WORKERS=true`
4. Considera RAID 0 o múltiples discos

### Escenario B: "Sistema balanceado" pero docs/min bajo

```
Capacidad lectura: 400 docs/min
Capacidad API: 450 docs/min
Docs/min actual: 400
```

**Diagnóstico:** Ambos están al límite, pero no saturados

**Posibles causas:**
1. **MongoDB es el cuello de botella**
   - Verifica `Docs/min` en sección MongoDB
   - Si MongoDB docs/min >> API docs/min → MongoDB no es el problema
   - Si MongoDB docs/min ≈ API docs/min → MongoDB puede ser el problema

2. **Event Loop saturado**
   - Demasiadas tareas compitiendo
   - Solución: Reduce `CONCURRENCY`

3. **Red limitada**
   - Ancho de banda insuficiente
   - Latencia de red alta

### Escenario C: API docs/min alto pero timeouts altos

```
Docs/min: 800
Timeouts: 40%
```

**Diagnóstico:** El API está saturado o rechazando requests

**Soluciones:**
1. Verifica rate limiting en el API
2. Contacta al equipo del API
3. Reduce `CONCURRENCY`

## 🎯 Diagnóstico Específico por Métrica

### 1. Latencia de Lectura de Archivos

```
📁 Latencia Lectura (ms): min=X | avg=Y | max=Z
```

**Si avg > 50ms:**
- 🔴 Problema: Disco lento (probablemente HDD)
- ✅ Solución: Usa SSD o aumenta `FILE_WORKER_POOL_SIZE`

**Si avg < 20ms:**
- ✅ Lectura está optimizada

### 2. Latencia API

```
⏱️ Latencia API por LLAMADA: min=X | avg=Y | max=Z
```

**Si avg > 5000ms:**
- 🔴 Problema: API muy lento
- ✅ Solución: Contacta al equipo del API

**Si avg < 2000ms:**
- ✅ API responde bien

### 3. Tamaño de Payload

```
📦 Tamaño promedio payload: XXX KB
```

**Si avg > 1000KB (1MB):**
- 🔴 Problema: Archivos muy grandes
- ✅ Solución: Aumenta `API_TIMEOUT_MAX` y `API_TIMEOUT_PER_KB`

**Si avg < 500KB:**
- ✅ Tamaño normal

### 4. MongoDB

```
🗄️ Docs/min: XXX
```

**Si MongoDB docs/min < API docs/min:**
- 🔴 Problema: MongoDB es el cuello de botella
- ✅ Solución: Aumenta `CURSOR_BATCH_MULTIPLIER`

**Si MongoDB docs/min >> API docs/min:**
- ✅ MongoDB está optimizado

### 5. Timeouts por Tamaño

```
📉 Timeouts: XX (pequeños: X, medianos: X, grandes: X)
```

**Si timeouts en GRANDES es alto:**
- 🔴 Problema: Timeout insuficiente para archivos grandes
- ✅ Solución: Aumenta `API_TIMEOUT_MAX`

**Si timeouts en PEQUEÑOS es alto:**
- 🔴 Problema: API lento o red mala
- ✅ Solución: Aumenta `API_TIMEOUT` (base)

## 🔬 Test Específicos

### Test 1: ¿Es la Lectura de Archivos?

```bash
# Desactiva el API (modo dry-run)
DRY_RUN=true
CONCURRENCY=100

# Ejecuta por 5 minutos
node index.js
```

**Observa:** `Archivos/min`

**Si archivos/min < 4000:**
- 🔴 La lectura es el problema
- Solución: SSD + más workers

**Si archivos/min > 4000:**
- ✅ La lectura no es el problema

### Test 2: ¿Es MongoDB?

```bash
# Aumenta cursor batch al máximo
CURSOR_BATCH_MULTIPLIER=30
CONCURRENCY=50

# Ejecuta por 5 minutos
node index.js
```

**Observa:** `MongoDB Docs/min`

**Si MongoDB docs/min < 1000:**
- 🔴 MongoDB es el problema
- Solución: Optimiza índices o usa réplica más cercana

**Si MongoDB docs/min > 5000:**
- ✅ MongoDB no es el problema

### Test 3: ¿Es el API?

```bash
# Configuración normal pero observa latencia
CONCURRENCY=50
USE_FILE_WORKERS=true

# Ejecuta por 10 minutos
node index.js
```

**Observa:** `Latencia API por LLAMADA`

**Si avg > 3000ms:**
- 🔴 El API es lento
- Contacta al equipo del API

**Si avg < 1500ms:**
- ✅ El API responde bien
- El problema está en otro lado

## 📊 Tabla de Diagnóstico Rápido

| Síntoma | Causa Probable | Solución |
|---------|---------------|----------|
| Latencia lectura >50ms | Disco lento (HDD) | SSD + Workers |
| Latencia API >5000ms | API lento | Contactar equipo API |
| MongoDB docs/min bajo | MongoDB lento | Optimizar índices |
| Timeouts >20% | Timeout insuficiente | Aumentar timeouts |
| Docs/min bajo pero todo OK | Event loop saturado | Reducir CONCURRENCY |
| Cache hit rate 0% | Sin duplicados | Normal, ignorar |

## 🎯 Plan de Acción

### Paso 1: Ejecutar Benchmark (10 min)
```bash
cp .env.benchmark .env
node index.js
```

### Paso 2: Capturar Métricas

Anota estos valores de los logs:
```
Latencia lectura avg: _____ms
Latencia API avg: _____ms
MongoDB docs/min: _____
API docs/min: _____
Archivos/min: _____
Timeouts: _____%
```

### Paso 3: Identificar Cuello de Botella

Usa esta fórmula:
```
Si Latencia lectura > 50ms → Problema: DISCO
Si Latencia API > 5000ms → Problema: API
Si MongoDB docs/min < 1000 → Problema: MONGODB
Si Timeouts > 20% → Problema: TIMEOUTS
Si todo OK pero docs/min bajo → Problema: CONCURRENCY o RED
```

### Paso 4: Aplicar Solución Específica

Basado en el diagnóstico, usa la configuración apropiada:
- Problema DISCO → `.env.velocidad` + SSD
- Problema API → Contactar equipo API
- Problema MONGODB → Optimizar índices
- Problema TIMEOUTS → Aumentar timeouts
- Problema CONCURRENCY → Ajustar CONCURRENCY

## 💡 Mi Hipótesis (Basada en tus Métricas)

```
Latencia lectura: 38ms (OK, pero puede mejorar)
Latencia API: 4505ms (ALTO)
Timeouts: 29% (MUY ALTO)
```

**Diagnóstico probable:**
1. **API es el cuello de botella principal** (latencia 4.5s)
2. **Timeouts muy altos** (29%) indican API saturado o lento
3. **Lectura de archivos** puede mejorar con workers

**Solución recomendada:**
1. Activa `USE_FILE_WORKERS=true`
2. Aumenta timeouts dinámicos
3. Contacta al equipo del API para verificar:
   - ¿Hay rate limiting?
   - ¿El servidor está saturado?
   - ¿La red entre tu servidor y el API es buena?

## 🚀 Configuración Optimizada para 2000 req/min

Si el API realmente puede manejar 2000 req/min:

```env
CONCURRENCY=150  # Muy alto
USE_FILE_WORKERS=true
FILE_WORKER_POOL_SIZE=12
API_TIMEOUT_MAX=120000
CURSOR_BATCH_MULTIPLIER=25
```

**Pero primero:** Ejecuta el benchmark para confirmar dónde está el problema real.
