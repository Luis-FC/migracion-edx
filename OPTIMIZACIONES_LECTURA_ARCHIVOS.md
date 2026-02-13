# 🚀 Optimizaciones de Lectura de Archivos

## 📊 Situación Actual
- Velocidad actual: 16ms promedio (ya es bueno)
- Throughput: 449 archivos/min

## ✅ Optimizaciones Implementadas

### 1. Lectura Paralela de XML y PDF
**Antes:**
```javascript
const xmlBase64 = await leerBase64Seguro(xmlSource)  // Espera
const pdfBase64 = await leerBase64Seguro(pdfSource)  // Espera
// Tiempo total: T(xml) + T(pdf)
```

**Ahora:**
```javascript
const { xmlBase64, pdfBase64 } = await leerArchivosParalelo(sources)
// Tiempo total: max(T(xml), T(pdf))
```

**Beneficio:** Reduce tiempo de lectura en ~40-50% cuando hay ambos archivos.

### 2. Cache LRU de Archivos
- Caché en memoria de los últimos 1,000 archivos leídos
- Útil si hay archivos duplicados o repetidos
- Configurable: `FILE_CACHE_SIZE=1000`

**Beneficio:** 
- Cache hit: ~0ms (instantáneo)
- Reduce I/O del disco
- Especialmente útil si hay documentos duplicados

### 3. fs.promises.access en lugar de fs.existsSync
**Antes:**
```javascript
if (!fs.existsSync(ruta)) return null  // Bloquea event loop
```

**Ahora:**
```javascript
await fs.promises.access(ruta, fs.constants.R_OK)  // Async
```

**Beneficio:** No bloquea el event loop, mejor concurrencia.

### 4. Métricas de Caché
Ahora verás en los logs:
```
📁 ===== RESUMEN LECTURA DE ARCHIVOS =====
📂 Total archivos leídos: XXX
⏱️ Latencia Lectura (ms): min=X | avg=Y | max=Z
💾 Caché: XXX hits | XXX misses | XX% hit rate
🚀 Archivos/min: XXX
```

## 📈 Mejora Esperada

### Escenario 1: Sin archivos duplicados
- **Lectura paralela**: 40-50% más rápido
- **fs.promises.access**: 5-10% más rápido
- **Total**: ~45-60% mejora

### Escenario 2: Con archivos duplicados (10% duplicados)
- **Lectura paralela**: 40-50% más rápido
- **Cache hits**: 10% instantáneo
- **Total**: ~50-70% mejora

### Cálculo Conservador
```
Antes: 16ms promedio
Ahora: ~8-10ms promedio (con lectura paralela)
Mejora: 40-50%
```

## ⚙️ Configuración

### Ajustar tamaño de caché
```env
FILE_CACHE_SIZE=2000  # Aumentar si tienes memoria disponible
```

**Memoria estimada:**
- 1,000 archivos × ~50KB promedio = ~50MB
- 2,000 archivos × ~50KB promedio = ~100MB

### Desactivar caché (si no hay duplicados)
```env
FILE_CACHE_SIZE=0
```

## 🎯 Cuándo Usar Qué

### Cache Grande (2000-5000)
- Hay muchos archivos duplicados
- Tienes memoria disponible (>4GB libre)
- Procesamiento de múltiples RFCs con archivos compartidos

### Cache Mediano (1000) - Default
- Balance entre memoria y rendimiento
- Uso general

### Cache Pequeño (100-500)
- Poca memoria disponible
- Pocos archivos duplicados
- Archivos muy grandes (>1MB)

### Sin Cache (0)
- No hay archivos duplicados
- Memoria muy limitada
- Archivos únicos por documento

## 📊 Monitoreo

Revisa el cache hit rate en los logs:
- **>50%**: Excelente, el caché está funcionando muy bien
- **20-50%**: Bueno, hay algunos duplicados
- **<20%**: Considera reducir `FILE_CACHE_SIZE` para liberar memoria
- **0%**: No hay duplicados, considera desactivar el caché

## ⚠️ Notas Importantes

1. **Memoria**: El caché usa memoria RAM. Monitorea el uso de memoria del proceso.
2. **Archivos grandes**: Si los archivos son >1MB, reduce `FILE_CACHE_SIZE`.
3. **Lectura paralela**: Siempre activa, no requiere configuración.
4. **Thread-safe**: El caché es seguro para uso concurrente.

## 🔍 Troubleshooting

### Si la latencia no mejora:
1. Verifica que ambos archivos (XML y PDF) existan
2. Revisa el cache hit rate
3. Considera aumentar `FILE_CACHE_SIZE`
4. Verifica que el disco no esté saturado (I/O wait)

### Si el proceso usa mucha memoria:
1. Reduce `FILE_CACHE_SIZE`
2. Verifica el tamaño promedio de archivos
3. Considera desactivar el caché si no hay duplicados

## 🎯 Resultado Esperado

Con estas optimizaciones:
```
Antes: 16ms promedio → 449 archivos/min
Ahora: 8-10ms promedio → 700-900 archivos/min
```

**Pero recuerda:** El API sigue siendo el cuello de botella (2,681ms), así que la mejora en throughput general será limitada hasta que optimices el API.
