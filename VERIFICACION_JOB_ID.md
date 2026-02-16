# Verificación de job_id y status en History

## Cambios Implementados

Se modificó `src/processor.js` para:

1. **Validar que document_type y contenido coincidan** antes de enviar al API
2. **Extraer y guardar** los campos `job_id` y `status` que devuelve el API
3. **Guardar un resumen del payload** enviado al API

```javascript
// Validación antes de enviar
for (const doc of payload.documents) {
  const decoded = Buffer.from(doc.document_data, 'base64').toString('utf8', 0, 100)
  
  if (doc.document_type === 'xml') {
    if (!decoded.includes('<?xml') && !decoded.includes('<cfdi:')) {
      throw new Error('Validación fallida: XML no contiene marcadores XML válidos')
    }
  } else if (doc.document_type === 'pdf') {
    if (!decoded.includes('%PDF')) {
      throw new Error('Validación fallida: PDF no contiene marcador %PDF')
    }
  }
}

// Guardar en history
await registrarBulk(historyCol, {
  uuid: doc.uuid,
  dbOrigen,
  // ... otros campos
  apiResponse: {      // ← Respuesta del API
    jobId,
    jobStatus
  },
  payloadSent: {      // ← Resumen del payload enviado
    entry_point: 'emision',
    documents: [
      {
        document_type: 'xml',
        data_length: 12345,
        data_preview: 'PD94bWwgdmVyc2lvbj0iMS4wIi...'
      }
    ]
  }
})
```

## Logs Agregados

Se agregaron logs para confirmar la validación del payload:

- ✅ Si la validación pasa: `✅ [VALIDACIÓN] Payload validado: 2 documentos correctos`
- ❌ Si XML no es válido: `❌ [VALIDACIÓN] document_type='xml' pero contenido NO es XML`
- ❌ Si PDF no es válido: `❌ [VALIDACIÓN] document_type='pdf' pero contenido NO es PDF`

Si hay un error de validación, el documento NO se enviará al API y se marcará como fallido.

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
  "payloadSent": {
    "entry_point": "emision",
    "documents": [
      {
        "document_type": "xml",
        "data_length": 12345,
        "data_preview": "PD94bWwgdmVyc2lvbj0iMS4wIi..."
      },
      {
        "document_type": "pdf",
        "data_length": 54321,
        "data_preview": "JVBERi0xLjQKJeLjz9MKMyAwIG9i..."
      }
    ]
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

Los datos del API están agrupados en `apiResponse` y el payload enviado en `payloadSent`, lo que permite:
- **Validación automática**: Verifica que XML sea XML y PDF sea PDF antes de enviar
- **Trazabilidad completa**: Sabes exactamente qué se envió al API
- **Debugging fácil**: Si hay un error, puedes ver el payload exacto que se envió
- **Mantener organizados** todos los campos relacionados con la comunicación del API
- **Consultas más claras**: `db.api_upload_history.find({ "apiResponse.jobId": "..." })`
- **Sin saturar la BD**: Solo se guarda un resumen del payload (longitud y preview), no los datos completos

## Próximos Pasos

1. Ejecuta el proceso con una instancia
2. Revisa los logs para confirmar que aparecen los job_id
3. Ejecuta `node test/verify-job-fields.js` para verificar en MongoDB
4. Si todo funciona correctamente, los campos estarán disponibles para consultas futuras
