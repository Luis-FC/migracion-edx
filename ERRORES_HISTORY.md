# Códigos de Error en History

Este documento explica los diferentes `errorId` que se guardan en la colección `api_upload_history` cuando un documento falla.

---

## Estructura de Error

Cuando un documento falla, se guarda con:

```json
{
  "uuid": "...",
  "dbOrigen": "AAI580414GA9",
  "status": "failed",
  "error": {
    "errorId": 0,
    "mensaje": "Descripción del error",
    "statusCode": 400  // Solo para errores del API
  }
}
```

---

## Códigos de Error (errorId)

### errorId: 0 - Error del API

**Causa**: El API rechazó el documento o hubo un error de red/timeout.

**Ejemplos**:
- Error de validación del API
- Timeout al enviar
- Error 500 del servidor
- Error de red

**Campos adicionales**:
- `statusCode`: Código HTTP de la respuesta (si aplica)
- `mensaje`: Mensaje de error del API o descripción del problema

**Ejemplo**:
```json
{
  "error": {
    "errorId": 0,
    "mensaje": "Unexpected error during upload: 400: Error parsing XML invoice",
    "statusCode": 400
  }
}
```

**Acción**: Revisar el mensaje de error para determinar si es un problema del documento o del API.

---

### errorId: 1 - Sin Archivos

**Causa**: El documento no tiene archivos XML ni PDF disponibles.

**Razones posibles**:
- Archivos no existen en el disco
- Ruta incorrecta en MongoDB
- Archivos fueron eliminados

**Ejemplo**:
```json
{
  "error": {
    "errorId": 1,
    "mensaje": "Sin archivos"
  }
}
```

**Acción**: Verificar que los archivos existan en las rutas especificadas en `sources`.

---

### errorId: 2 - Validación de Payload Fallida

**Causa**: El contenido del archivo no coincide con su tipo declarado.

**Razones posibles**:
- XML contiene datos de PDF (o viceversa)
- Archivo corrupto
- Encoding incorrecto
- Problema en la lectura del archivo

**Ejemplos**:
```json
{
  "error": {
    "errorId": 2,
    "mensaje": "Validación de payload fallida: document_type='xml' pero contenido NO es XML. Preview: %PDF-1.4..."
  }
}
```

```json
{
  "error": {
    "errorId": 2,
    "mensaje": "Validación de payload fallida: document_type='pdf' pero contenido NO es PDF. Preview: <?xml version..."
  }
}
```

**Acción**: 
1. Revisar el preview en el mensaje de error
2. Verificar que el archivo en disco sea del tipo correcto
3. Verificar que los `sources` en MongoDB tengan el `type` correcto:
   - `'000'` o `'001'` para XML (se intenta '001' primero, luego '000' como fallback)
   - `'002'` para PDF

---

## Consultas Útiles

### Contar errores por tipo

```javascript
// Error del API
db.api_upload_history.countDocuments({ "error.errorId": 0 })

// Sin archivos
db.api_upload_history.countDocuments({ "error.errorId": 1 })

// Validación fallida
db.api_upload_history.countDocuments({ "error.errorId": 2 })
```

### Ver ejemplos de cada tipo de error

```javascript
// Errores del API
db.api_upload_history.find({ "error.errorId": 0 }).limit(5)

// Sin archivos
db.api_upload_history.find({ "error.errorId": 1 }).limit(5)

// Validación fallida
db.api_upload_history.find({ "error.errorId": 2 }).limit(5)
```

### Buscar errores de validación específicos

```javascript
// XMLs que contienen PDF
db.api_upload_history.find({ 
  "error.errorId": 2,
  "error.mensaje": /document_type='xml' pero contenido NO es XML/
})

// PDFs que contienen XML
db.api_upload_history.find({ 
  "error.errorId": 2,
  "error.mensaje": /document_type='pdf' pero contenido NO es PDF/
})
```

---

## Comportamiento del Sistema

### Cuando ocurre un error:

1. **Se registra en history**: El documento se guarda con `status: 'failed'` y el error correspondiente
2. **Se actualiza el estado**: Incrementa contadores de fallidos
3. **Se continúa procesando**: El error NO interrumpe el proceso, se continúa con el siguiente documento
4. **Se actualizan métricas**: `docsFailed` se incrementa en Prometheus

### El proceso NO se interrumpe:

- Los errores se manejan de forma individual por documento
- Un documento con error no afecta a los demás
- El sistema continúa procesando hasta completar todos los documentos

---

## Debugging

Si encuentras muchos errores de tipo 2 (validación), ejecuta:

```bash
node test/verify-payload.js
```

Este script te ayudará a identificar si hay un problema sistemático con los archivos o la configuración.
