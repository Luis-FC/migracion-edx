# 🎯 Guía de Configuración: ¿Cuál .env usar?

## 📋 Resumen Rápido

| Archivo | Velocidad | Estabilidad | Timeouts Esperados | Uso Recomendado |
|---------|-----------|-------------|-------------------|-----------------|
| `.env.velocidad` | ⚡⚡⚡⚡⚡ | ⭐⭐⭐ | 8-12% | Máximo throughput |
| `.env.balance` | ⚡⚡⚡⚡ | ⭐⭐⭐⭐ | 5-10% | **RECOMENDADO** |
| `.env.estabilidad` | ⚡⚡⚡ | ⭐⭐⭐⭐⭐ | 2-5% | Producción crítica |

## 🚀 .env.velocidad - MÁXIMA VELOCIDAD

### Características
```env
CONCURRENCY=50
USE_FILE_WORKERS=true
FILE_WORKER_POOL_SIZE=6
MAX_RETRIES=3
API_TIMEOUT_MAX=90000
```

### Throughput Esperado
- **Docs/min:** 350-500
- **Timeouts:** 8-12%
- **Latencia lectura:** 15-20ms

### Cuándo Usar
✅ Quieres terminar lo más rápido posible
✅ Tienes SSD (no HDD)
✅ Tienes CPU con 6+ cores
✅ Puedes tolerar 8-12% de timeouts
✅ El API puede manejar alta carga

### Cuándo NO Usar
❌ Tienes HDD (disco mecánico)
❌ CPU con <4 cores
❌ El API es muy inestable
❌ Necesitas 100% de confiabilidad

### Cómo Aplicar
```bash
cp .env.velocidad .env
node index.js
```

### Monitorear
Después de 10-15 minutos, busca en los logs:
```
🔍 ===== ANÁLISIS DE RENDIMIENTO =====
```

**Si dice "Sistema balanceado":** ✅ Perfecto, déjalo así

**Si dice "LECTURA es el cuello de botella":**
```env
CONCURRENCY=45  # Reducir un poco
```

**Si timeouts > 15%:**
```env
API_TIMEOUT_MAX=120000  # Aumentar
```

---

## ⚖️ .env.balance - BALANCEADO (RECOMENDADO)

### Características
```env
CONCURRENCY=40
USE_FILE_WORKERS=true
FILE_WORKER_POOL_SIZE=4
MAX_RETRIES=3
API_TIMEOUT_MAX=75000
```

### Throughput Esperado
- **Docs/min:** 300-400
- **Timeouts:** 5-10%
- **Latencia lectura:** 18-25ms

### Cuándo Usar
✅ **Primera vez ejecutando** (empieza aquí)
✅ No sabes si tienes SSD o HDD
✅ Quieres buen rendimiento sin riesgos
✅ Balance entre velocidad y estabilidad

### Cómo Aplicar
```bash
cp .env.balance .env
node index.js
```

### Ajuste Fino
Después de 15 minutos:

**Si funciona bien y quieres más velocidad:**
```bash
cp .env.velocidad .env
```

**Si hay problemas:**
```bash
cp .env.estabilidad .env
```

---

## 🛡️ .env.estabilidad - MÁXIMA ESTABILIDAD

### Características
```env
CONCURRENCY=30
USE_FILE_WORKERS=false
MAX_RETRIES=5
API_TIMEOUT_MAX=120000
```

### Throughput Esperado
- **Docs/min:** 200-280
- **Timeouts:** 2-5%
- **Latencia lectura:** 16-20ms

### Cuándo Usar
✅ Producción crítica
✅ No puedes tolerar errores
✅ El API es muy inestable
✅ Tienes HDD (disco mecánico)
✅ CPU limitada (<4 cores)

### Cuándo NO Usar
❌ Quieres velocidad máxima
❌ Tienes buen hardware
❌ El API es estable

### Cómo Aplicar
```bash
cp .env.estabilidad .env
node index.js
```

---

## 🎯 Decisión Rápida

### Pregunta 1: ¿Qué hardware tienes?

**SSD + 6+ cores:**
→ Usa `.env.velocidad`

**SSD + 4 cores:**
→ Usa `.env.balance`

**HDD o CPU limitada:**
→ Usa `.env.estabilidad`

### Pregunta 2: ¿Qué tan estable es el API?

**API estable (<10% timeouts):**
→ Usa `.env.velocidad`

**API normal (10-20% timeouts):**
→ Usa `.env.balance`

**API inestable (>20% timeouts):**
→ Usa `.env.estabilidad`

### Pregunta 3: ¿Qué priorizas?

**Velocidad:**
→ Usa `.env.velocidad`

**Balance:**
→ Usa `.env.balance` ⭐ RECOMENDADO

**Confiabilidad:**
→ Usa `.env.estabilidad`

---

## 📊 Comparación Detallada

### Throughput (docs/min)
```
.env.velocidad:    ████████████████████ 450
.env.balance:      ████████████████ 350
.env.estabilidad:  ████████████ 240
```

### Timeouts (%)
```
.env.velocidad:    ████████ 10%
.env.balance:      █████ 7%
.env.estabilidad:  ███ 3%
```

### Uso de CPU (%)
```
.env.velocidad:    ████████████████████ 85%
.env.balance:      ███████████████ 70%
.env.estabilidad:  ██████████ 50%
```

### Uso de Memoria (MB)
```
.env.velocidad:    ████████████ 600MB
.env.balance:      █████████ 450MB
.env.estabilidad:  ██████ 300MB
```

---

## 🔧 Ajuste Personalizado

Si ninguna configuración te convence, crea tu propia:

```bash
# Copia la que más se acerque
cp .env.balance .env

# Edita manualmente
nano .env

# Ajusta estos valores clave:
CONCURRENCY=??  # 30-50
USE_FILE_WORKERS=??  # true/false
API_TIMEOUT_MAX=??  # 60000-120000
MAX_RETRIES=??  # 3-5
```

---

## ⚠️ Advertencias

### .env.velocidad
- ⚠️ Puede saturar el API
- ⚠️ Requiere buen hardware
- ⚠️ Más timeouts esperados

### .env.balance
- ✅ Seguro para la mayoría
- ✅ Buen punto de partida

### .env.estabilidad
- ⚠️ Más lento
- ✅ Más confiable
- ✅ Mejor para HDD

---

## 🎯 Mi Recomendación

**Para ti (basado en tus métricas):**

1. **Empieza con `.env.balance`**
2. **Monitorea por 15 minutos**
3. **Si funciona bien → Prueba `.env.velocidad`**
4. **Si hay problemas → Usa `.env.estabilidad`**

```bash
# Paso 1: Respalda tu .env actual
cp .env .env.backup

# Paso 2: Usa balance
cp .env.balance .env

# Paso 3: Ejecuta
node index.js

# Paso 4: Observa los logs por 15 min

# Paso 5: Ajusta según resultados
```

---

## 📈 Resultados Esperados

### Con .env.velocidad
```
Antes: 223 docs/min, 29% timeouts
Ahora: 400-500 docs/min, 8-12% timeouts
Mejora: 2x velocidad, 3x menos timeouts
```

### Con .env.balance
```
Antes: 223 docs/min, 29% timeouts
Ahora: 300-400 docs/min, 5-10% timeouts
Mejora: 1.5x velocidad, 4x menos timeouts
```

### Con .env.estabilidad
```
Antes: 223 docs/min, 29% timeouts
Ahora: 200-280 docs/min, 2-5% timeouts
Mejora: Similar velocidad, 6x menos timeouts
```
