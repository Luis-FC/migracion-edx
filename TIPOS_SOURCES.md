# Tipos de Sources en MongoDB

Este documento explica cómo se manejan los diferentes tipos de archivos en el campo `sources` de los documentos.

---

## Tipos Válidos

### XML (Comprobante Fiscal)
- **Tipo '001'**: XML principal (prioridad)
- **Tipo '000'**: XML alternativo (fallback)

El sistema intenta primero obtener el XML con tipo `'001'`. Si no existe, intenta con tipo `'000'`.

### PDF (Representación Impresa)
- **Tipo '002'**: PDF del comprobante

---

## Lógica de Lectura

```javascript
// 1. Intentar obtener XML tipo '001'
let xmlSource = sources.find(s => s.type === '001')

// 2. Si no existe, intentar tipo '000'
if (!xmlSource) {
  xmlSource = sources.find(s => s.type === '000')
}

// 3. Obtener PDF tipo '002'
const pdfSource = sources.find(s => s.type === '002')
```

---

## Estructura de Sources en MongoDB

```json
{
  "uuid": "ABC123",
  "sources": [
    {
      "type": "001",
      "filePath": "/path/to/invoices",
      "fileName": "ABC123.xml"
    },
    {
      "type": "002",
      "filePath": "/path/to/invoices",
      "fileName": "ABC123.pdf"
    }
  ]
}
```

O con XML alternativo:

```json
{
  "uuid": "XYZ789",
  "sources": [
    {
      "type": "000",
      "filePath": "/path/to/invoices",
      "fileName": "XYZ789.xml"
    },
    {
      "type": "002",
      "filePath": "/path/to/invoices",
      "fileName": "XYZ789.pdf"
    }
  ]
}
```

---

## Casos de Uso

### Caso 1: Documento con XML tipo '001' y PDF
```json
{
  "sources": [
    { "type": "001", "filePath": "/data", "fileName": "doc.xml" },
    { "type": "002", "filePath": "/data", "fileName": "doc.pdf" }
  ]
}
```
✅ Se usa el XML tipo '001'

### Caso 2: Documento solo con XML tipo '000' y PDF
```json
{
  "sources": [
    { "type": "000", "filePath": "/data", "fileName": "doc.xml" },
    { "type": "002", "filePath": "/data", "fileName": "doc.pdf" }
  ]
}
```
✅ Se usa el XML tipo '000' (fallback)

### Caso 3: Documento con ambos tipos de XML
```json
{
  "sources": [
    { "type": "001", "filePath": "/data", "fileName": "doc_v1.xml" },
    { "type": "000", "filePath": "/data", "fileName": "doc_v0.xml" },
    { "type": "002", "filePath": "/data", "fileName": "doc.pdf" }
  ]
}
```
✅ Se usa el XML tipo '001' (tiene prioridad)

### Caso 4: Documento sin XML
```json
{
  "sources": [
    { "type": "002", "filePath": "/data", "fileName": "doc.pdf" }
  ]
}
```
❌ Se marca como fallido (errorId: 1 - Sin archivos)

---

## Validación de Contenido

Independientemente del tipo ('000' o '001'), el contenido del archivo XML debe:
- Contener `<?xml` al inicio, O
- Contener `<cfdi:` en el contenido

Si el archivo no cumple con esto, se marca como fallido con errorId: 2 (Validación fallida).

---

## Logs del Sistema

Cuando se lee un documento, los logs muestran qué tipo se está usando:

```
📂 [LECTURA] uuid=ABC123
   XML (tipo 001): /path/to/doc.xml | length=12345
   PDF (tipo 002): /path/to/doc.pdf | length=54321
```

O con fallback:

```
📂 [LECTURA] uuid=XYZ789
   XML (tipo 000): /path/to/doc.xml | length=12345
   PDF (tipo 002): /path/to/doc.pdf | length=54321
```

---

## Verificación

Para verificar que los tipos en tu base de datos son correctos, ejecuta:

```bash
node test/verify-sources.js
```

Este script verifica:
- Que los tipos sean válidos ('000', '001', '002')
- Que los archivos XML realmente sean XML
- Que los archivos PDF realmente sean PDF
- Que no haya mezclas de tipos

---

## Migración de Datos

Si tienes documentos con tipos incorrectos, puedes corregirlos con:

```javascript
// Cambiar todos los XML de tipo '003' a '001'
db.invoices.updateMany(
  { "sources.type": "003" },
  { $set: { "sources.$[elem].type": "001" } },
  { arrayFilters: [{ "elem.type": "003" }] }
)

// Verificar tipos únicos en la colección
db.invoices.aggregate([
  { $unwind: "$sources" },
  { $group: { _id: "$sources.type", count: { $sum: 1 } } },
  { $sort: { _id: 1 } }
])
```
