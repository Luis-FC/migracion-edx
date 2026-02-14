# Verificación de job_id y status en History

## Cambios Implementados

Se modificó `src/processor.js` para extraer y guardar los campos `job_id` y `status` que devuelve el API:

```javascript
// Extraer job_id y status de la respuesta del API
const jobId = response?.data?.job_id || null
const jobStatus = response?.data?.status || null

await registrarBulk(historyCol, {
  uuid: doc.uuid,
  dbOrigen,
  fechaEmision: doc.fechaEmision,
  fechaTimbrado: doc.fechaTimbrado,
  xmlExiste: !!xmlBase64,
  pdfExiste: !!pdfBase64,
  status: 'sent',
  apiResponse: {      // ← NUEVO
    jobId,            // ← NUEVO
    jobStatus         // ← NUEVO
  }
})
```

## Logs Agregados

Se agregaron logs para confirmar que los valores se están extrayendo:

- ✅ Si hay job_id: `📋 [API] job_id=019c5c80-0bfc-75ef-82ea-f907d75f2d03 status=processing`
- ⚠️  Si NO hay job_id: `⚠️  [API] Respuesta sin job_id. Response data: {...}`

## Cómo Verificar

### 1. Durante la Ejecución

Busca en los logs líneas como:
```
📋 [API] job_id=019c5c80-0bfc-75ef-82ea-f907d75f2d03 status=processing
```

Si ves warnings como:
```
⚠️  [API] Respuesta sin job_id. Response data: {...}
```

Significa que el API no está devolviendo job_id en la respuesta.

### 2. Verificar en MongoDB

Ejecuta el script de verificación:

```bash
node test/verify-job-fields.js
```

Este script:
- Busca los últimos 10 documentos con status 'sent'
- Muestra si tienen job_id y jobStatus
- Muestra un ejemplo completo de documento

### 3. Consulta Manual en MongoDB

```javascript
db.api_upload_history.find({ status: 'sent' }).sort({ fecha: -1 }).limit(5)
```

Deberías ver documentos como:
```json
{
  "_id": ObjectId("..."),
  "uuid": "...",
  "dbOrigen": "AAI580414GA9",
  "status": "sent",
  "apiResponse": {
    "jobId": "019c5c80-0bfc-75ef-82ea-f907d75f2d03",
    "jobStatus": "processing"
  },
  "fecha": ISODate("2026-02-14T...")
}
```

## Posibles Problemas

### Si apiResponse.jobId es null en todos los documentos:

1. **El API no devuelve job_id**: Verifica la respuesta real del API
2. **Estructura diferente**: Puede ser `response.job_id` en lugar de `response.data.job_id`
3. **Documentos antiguos**: Los documentos anteriores a este cambio no tendrán apiResponse

### Si ves el warning "Respuesta sin job_id":

Revisa el log completo para ver qué estructura tiene realmente la respuesta del API. Puede que necesites ajustar en `src/processor.js`:

```javascript
// Si la respuesta es directamente response.job_id
const jobId = response?.job_id || null
const jobStatus = response?.status || null

// O si está en otro nivel
const jobId = response?.result?.job_id || null
```

## Ventajas de la Estructura Actual

Los datos del API están agrupados en `apiResponse`, lo que permite:
- Mantener organizados todos los campos relacionados con la respuesta del API
- Agregar fácilmente más campos en el futuro sin contaminar el nivel raíz del documento
- Consultas más claras: `db.api_upload_history.find({ "apiResponse.jobId": "..." })`

## Próximos Pasos

1. Ejecuta el proceso con una instancia
2. Revisa los logs para confirmar que aparecen los job_id
3. Ejecuta `node test/verify-job-fields.js` para verificar en MongoDB
4. Si todo funciona correctamente, los campos estarán disponibles para consultas futuras
