# ⏱️ Timeout Dinámico Basado en Tamaño de Payload

## 🎯 Problema

Con timeout fijo, archivos grandes causan timeouts innecesarios:
```
Archivo pequeño (50KB): Timeout 10s → OK ✅
Archivo grande (2MB): Timeout 10s → TIMEOUT ❌
```

## ✅ Solución: Timeout Dinámico

El timeout ahora se ajusta automáticamente según el tamaño del payload:

### Fórmula
```javascript
timeout = baseTimeout + (sizeKB × msPerKB)
timeout = Math.max(minTimeout, Math.min(maxTimeout, timeout))
```

### Ejemplo
```
Configuración:
- API_TIMEOUT=10000 (base)
- API_TIMEOUT_PER_KB=50 (50ms por KB)
- API_TIMEOUT_MIN=5000
- API_TIMEOUT_MAX=60000

Archivo pequeño (50KB):
timeout = 10000 + (50 × 50) = 12,500ms ✅

Archivo mediano (500KB):
timeout = 10000 + (500 × 50) = 35,000ms ✅

Archivo grande (2MB = 2048KB):
timeout = 10000 + (2048 × 50) = 112,400ms
→ Limitado a 60,000ms (max) ✅
```

## 📊 Métricas Nuevas

Ahora verás en los logs:

```
📊 ===== RESUMEN API =====
📦 Tamaño promedio payload: 245.3KB
📉 Timeouts: 45 (pequeños: 5, medianos: 15, grandes: 25)
```

**Categorías:**
- Pequeños: <100KB
- Medianos: 100-500KB
- Grandes: >500KB

## ⚙️ Configuración

### Configuración Conservadora (Recomendada)
```env
API_TIMEOUT=10000  # Base 10s
API_TIMEOUT_MIN=5000  # Mínimo 5s
API_TIMEOUT_MAX=60000  # Máximo 60s
API_TIMEOUT_PER_KB=50  # 50ms por KB
```

**Resultado:**
- 50KB → 12.5s
- 500KB → 35s
- 2MB → 60s (max)

### Configuración Agresiva (Más rápido, más riesgo)
```env
API_TIMEOUT=8000
API_TIMEOUT_MIN=5000
API_TIMEOUT_MAX=45000
API_TIMEOUT_PER_KB=30  # Menos tiempo por KB
```

**Resultado:**
- 50KB → 9.5s
- 500KB → 23s
- 2MB → 45s (max)

### Configuración Tolerante (Más lento, menos timeouts)
```env
API_TIMEOUT=15000
API_TIMEOUT_MIN=10000
API_TIMEOUT_MAX=120000  # 2 minutos
API_TIMEOUT_PER_KB=100  # Más tiempo por KB
```

**Resultado:**
- 50KB → 20s
- 500KB → 65s
- 2MB → 120s (max)

## 📈 Beneficios

### Antes (Timeout Fijo)
```
Timeout: 10s para todos

Pequeños (50KB): 10s → Desperdicio de 8s ⚠️
Medianos (500KB): 10s → Timeout frecuente ❌
Grandes (2MB): 10s → Timeout siempre ❌

Tasa de timeouts: 29% 🔴
```

### Ahora (Timeout Dinámico)
```
Timeout: Ajustado por tamaño

Pequeños (50KB): 12.5s → Justo ✅
Medianos (500KB): 35s → Suficiente ✅
Grandes (2MB): 60s → Completa ✅

Tasa de timeouts esperada: 5-10% 🟢
```

## 🔍 Análisis de Timeouts

Los logs ahora muestran qué tamaños causan más timeouts:

```
📉 Timeouts: 45 (pequeños: 5, medianos: 15, grandes: 25)
```

**Interpretación:**

### Si timeouts en PEQUEÑOS es alto:
```
Problema: API muy lento o red mala
Solución: Aumentar API_TIMEOUT (base)
```

### Si timeouts en MEDIANOS es alto:
```
Problema: API_TIMEOUT_PER_KB muy bajo
Solución: Aumentar de 50 a 75-100
```

### Si timeouts en GRANDES es alto:
```
Problema: API_TIMEOUT_MAX muy bajo
Solución: Aumentar de 60000 a 90000-120000
```

## 🎯 Ajuste Fino

### Paso 1: Ejecuta con configuración default
```env
API_TIMEOUT=10000
API_TIMEOUT_PER_KB=50
API_TIMEOUT_MAX=60000
```

### Paso 2: Observa los logs después de 15 minutos
```
📦 Tamaño promedio payload: XXX KB
📉 Timeouts: XX (pequeños: X, medianos: X, grandes: X)
```

### Paso 3: Ajusta según resultados

**Si timeouts en pequeños > 20%:**
```env
API_TIMEOUT=15000  # Aumentar base
```

**Si timeouts en medianos > 20%:**
```env
API_TIMEOUT_PER_KB=75  # Más tiempo por KB
```

**Si timeouts en grandes > 20%:**
```env
API_TIMEOUT_MAX=90000  # Aumentar máximo
```

## 💡 Casos de Uso

### Archivos Mixtos (tu caso)
```env
API_TIMEOUT=10000
API_TIMEOUT_PER_KB=50
API_TIMEOUT_MAX=60000
```

### Solo Archivos Pequeños (<200KB)
```env
API_TIMEOUT=8000
API_TIMEOUT_PER_KB=30
API_TIMEOUT_MAX=30000  # No necesitas más
```

### Archivos Muy Grandes (>5MB)
```env
API_TIMEOUT=15000
API_TIMEOUT_PER_KB=100
API_TIMEOUT_MAX=180000  # 3 minutos
```

## 🚨 Advertencias

1. **No pongas API_TIMEOUT_MAX muy alto**
   - Bloquea tareas por mucho tiempo
   - Reduce throughput
   - Recomendado: <120000 (2 min)

2. **No pongas API_TIMEOUT_PER_KB muy bajo**
   - Causará timeouts en archivos medianos
   - Mínimo recomendado: 30ms/KB

3. **Monitorea los logs**
   - Ajusta según distribución de timeouts
   - No uses valores arbitrarios

## ✅ Resultado Esperado

Con timeout dinámico:
```
Antes: 29% timeouts
Ahora: 5-10% timeouts (mejora de 3-6x)

Throughput: +20-40% (menos reintentos)
Latencia promedio: -15-25% (menos esperas)
```
