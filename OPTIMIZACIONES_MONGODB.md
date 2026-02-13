# Optimizaciones de MongoDB

## 🔍 Pregunta Original
¿Los archivos leídos están afectados por alguna constante o limitación de consultas a BD de donde se obtiene el path?

## ✅ Respuesta

**NO hay consultas adicionales a BD para obtener el path.** El path ya viene en el documento (`doc.sources`).

**PERO SÍ había limitaciones que afectaban el rendimiento:**

### Problemas Identificados

1. **Cursor batch size pequeño**: Solo traía 90 documentos (30 * 3) por fetch
2. **Sin proyección**: Traía el documento completo cuando solo necesitamos 4 campos
3. **Sin métricas de MongoDB**: No sabíamos cuántos round-trips hacíamos

## 🚀 Optimizaciones Aplicadas

### 1. Proyección de Campos
```javascript
projection: {
  uuid: 1,
  sources: 1,
  fechaEmision: 1,
  fechaTimbrado: 1,
  _id: 0
}
```

**Beneficio**: Reduce el tamaño de datos transferidos en ~70-90% (dependiendo del tamaño del documento completo)

### 2. Cursor Batch Size Aumentado
```javascript
// Antes: 90 documentos (30 * 3)
// Ahora: 300 documentos (30 * 10)
cursorBatch: config.cursorBatch
```

**Beneficio**: 
- Reduce round-trips a MongoDB en ~70%
- Menos latencia de red
- Mejor throughput

### 3. Métricas de MongoDB (nuevo)
Ahora se muestra cada 5 minutos:
```
🗄️ ===== RESUMEN MONGODB =====
📄 Documentos leídos: XXX
⏭️ Documentos omitidos: XXX
📦 Cursor fetches: XXX
💾 Datos transferidos: XX MB
🚀 Docs/min: XXX
```

### 4. Pool de Conexiones Optimizado
```javascript
maxPoolSize: 50,
minPoolSize: 10,
maxIdleTimeMS: 30000
```

**Beneficio**: Maneja 180 bases de datos simultáneamente sin crear/destruir conexiones constantemente

## 📊 Impacto Esperado

### Antes
- Cursor batch: 90 docs
- Datos por fetch: ~500KB (documento completo)
- Round-trips: Muchos

### Después
- Cursor batch: 300 docs
- Datos por fetch: ~50KB (solo campos necesarios)
- Round-trips: 70% menos

### Cálculo de Mejora
Si tienes 100,000 documentos:
- **Antes**: ~1,111 fetches (100k / 90)
- **Ahora**: ~334 fetches (100k / 300)
- **Reducción**: 777 round-trips menos = ~70% mejora

## 🎯 Configuración

Puedes ajustar el cursor batch en `.env`:
```env
CURSOR_BATCH_MULTIPLIER=10  # Default, puedes aumentar a 15-20 si tienes buena red
```

Valores recomendados:
- Red local/rápida: 15-20
- Red remota/lenta: 10
- Documentos muy grandes: 5-8

## 📈 Monitoreo

Revisa las métricas de MongoDB cada 5 minutos para ver:
1. Si el cursor fetch rate es bajo → aumenta `CURSOR_BATCH_MULTIPLIER`
2. Si hay muchos documentos omitidos → considera filtrar en la query
3. Si los MB transferidos son altos → verifica que la proyección esté funcionando

## ⚠️ Notas

- La proyección NO afecta la funcionalidad, solo reduce datos transferidos
- El cursor batch size NO afecta la lógica, solo el rendimiento
- Estos cambios son transparentes para el resto del código
