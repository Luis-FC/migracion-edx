# 🚀 Escalamiento Horizontal - Múltiples Instancias

## 🎯 Objetivo: 1,500 docs/min

### Estrategia

Ejecutar múltiples instancias del script en paralelo, cada una procesando un subconjunto de RFCs.

## 📊 Cálculo

```
Throughput por instancia: 281 docs/min
Instancias necesarias: 1,500 / 281 = 5.3 ≈ 6 instancias

Con 6 instancias:
6 × 281 = 1,686 docs/min ✅ (supera objetivo)
```

## 🔧 Implementación

### Opción A: Dividir RFCs Manualmente

**Script 1:**
```bash
# .env.instance1
RFCS_TO_PROCESS=AAI580414GA9,ECO8703238B9,VIT970211ES7,...  # 30 RFCs
CONCURRENCY=40
```

**Script 2:**
```bash
# .env.instance2
RFCS_TO_PROCESS=VPM5507058M9,EPM811006HH2,SMC9002172M8,...  # 30 RFCs
CONCURRENCY=40
```

**Ejecutar:**
```bash
# Terminal 1
cp .env.instance1 .env
node index.js

# Terminal 2
cp .env.instance2 .env
node index.js

# ... hasta 6 terminales
```

### Opción B: Script Automático de Distribución

```javascript
// distribute-rfcs.js
const totalRFCs = 180
const instances = 6
const rfcsPerInstance = Math.ceil(totalRFCs / instances)

const allRFCs = [
  "AAI580414GA9", "ECO8703238B9", "VIT970211ES7", ...
]

// Dividir en chunks
for (let i = 0; i < instances; i++) {
  const start = i * rfcsPerInstance
  const end = start + rfcsPerInstance
  const rfcs = allRFCs.slice(start, end)
  
  console.log(`Instance ${i + 1}: ${rfcs.length} RFCs`)
  console.log(rfcs.join(','))
}
```

### Opción C: Modificar index.js para Aceptar Parámetro

```javascript
// index.js
const instanceId = process.env.INSTANCE_ID || 1
const totalInstances = process.env.TOTAL_INSTANCES || 1

// Filtrar RFCs por instancia
const myRFCs = rfcDBs.filter((rfc, index) => {
  return index % totalInstances === (instanceId - 1)
})

console.log(`Instancia ${instanceId}/${totalInstances}: ${myRFCs.length} RFCs`)
```

**Ejecutar:**
```bash
# Terminal 1
INSTANCE_ID=1 TOTAL_INSTANCES=6 node index.js

# Terminal 2
INSTANCE_ID=2 TOTAL_INSTANCES=6 node index.js

# ... hasta 6
```

## 📈 Ventajas

✅ **Escalamiento lineal**
- 2x instancias = 2x throughput
- 6x instancias = 6x throughput

✅ **Sin cambios en el código**
- Usa el script actual
- Solo divide los RFCs

✅ **Tolerancia a fallos**
- Si una instancia falla, las otras continúan
- Puedes reiniciar solo la que falló

✅ **Flexible**
- Puedes agregar/quitar instancias dinámicamente
- Ajustar CONCURRENCY por instancia

## ⚠️ Consideraciones

### 1. Carga en el API

```
6 instancias × 40 CONCURRENCY = 240 requests simultáneos

¿El API puede manejar 240 requests simultáneos?
- Actual: Colapsa con >50
- Necesitas: 240 (5x más)

Solución: Reducir CONCURRENCY por instancia
6 instancias × 8 CONCURRENCY = 48 requests simultáneos
```

### 2. Carga en MongoDB

```
6 instancias × 1 cursor = 6 cursores simultáneos

MongoDB puede manejar fácilmente 6 cursores
✅ No es problema
```

### 3. Recursos del Servidor

```
Por instancia:
- CPU: ~10-20%
- RAM: ~200MB
- Red: ~5 Mbps

6 instancias:
- CPU: ~60-120%
- RAM: ~1.2GB
- Red: ~30 Mbps

Necesitas: Servidor con 2+ cores, 4GB+ RAM
```

### 4. Coordinación

```
Problema: ¿Cómo evitar que dos instancias procesen el mismo RFC?

Solución 1: División estática (recomendado)
- Cada instancia tiene su lista fija de RFCs
- Sin colisiones

Solución 2: Lock distribuido (complejo)
- Usar Redis para locks
- Cada instancia toma RFCs disponibles
```

## 🎯 Configuración Recomendada

### Para 1,500 docs/min

```bash
# 6 instancias
# CONCURRENCY reducido para no saturar API

# Instance 1
INSTANCE_ID=1
TOTAL_INSTANCES=6
CONCURRENCY=8  # Reducido
node index.js

# Instance 2
INSTANCE_ID=2
TOTAL_INSTANCES=6
CONCURRENCY=8
node index.js

# ... hasta 6

Total requests simultáneos: 6 × 8 = 48 ✅
Throughput esperado: 6 × 250 = 1,500 docs/min ✅
```

## 📊 Proyección

### Con API Actual (4s latencia)

```
CONCURRENCY por instancia: 8
Instancias: 6
Total CONCURRENCY: 48

Throughput por instancia: 8 / 4s * 60 = 120 docs/min
Throughput total: 6 × 120 = 720 docs/min

❌ No alcanza 1,500 docs/min
```

### Con API Optimizado (1s latencia)

```
CONCURRENCY por instancia: 40
Instancias: 6
Total CONCURRENCY: 240

Throughput por instancia: 40 / 1s * 60 = 2,400 docs/min
Throughput total: 6 × 2,400 = 14,400 docs/min

✅ Supera ampliamente 1,500 docs/min
```

## ✅ Conclusión

**Escalamiento horizontal funciona PERO:**

1. Con API actual (4s): Solo llegas a ~720 docs/min
2. Necesitas optimizar el API primero
3. Luego escalar horizontalmente

**Orden recomendado:**
1. Optimizar API (4s → 1s)
2. Escalar a 2-3 instancias
3. Llegar a 1,500+ docs/min

