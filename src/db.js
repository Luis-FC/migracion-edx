export async function cargarUuidsEnviados(historyCol, dbOrigen, dateFrom, dateTo) {
  const cursor = historyCol.find(
    {
      dbOrigen,
      fechaTimbrado: { $gte: dateFrom, $lte: dateTo },
      $or: [{ status: "sent" }, { "error.errorId": 1 }]
    },
    { projection: { uuid: 1 } }
  )

  const set = new Set()
  for await (const d of cursor) {
    set.add(d.uuid)
  }

  return set
}

export async function registrarBulk(col, data, buffer, bulkSize) {
  buffer.push({
    updateOne: {
      filter: { uuid: data.uuid, dbOrigen: data.dbOrigen },
      update: { $set: { ...data, fecha: new Date() } },
      upsert: true
    }
  })

  if (buffer.length >= bulkSize) {
    await executeBulkWriteWithRetry(col, buffer)
    buffer.length = 0 // Más eficiente que buffer = []
  }
  
  return buffer
}

async function executeBulkWriteWithRetry(col, buffer, maxRetries = 3) {
  let lastError
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await col.bulkWrite(buffer, { ordered: false })
      return // Éxito
    } catch (error) {
      lastError = error
      
      // Solo reintentar en errores de red/conexión
      const isNetworkError = 
        error.code === 'ECONNRESET' ||
        error.code === 'ETIMEDOUT' ||
        error.code === 'ENOTFOUND' ||
        error.message?.includes('connection') ||
        error.message?.includes('timeout')
      
      if (!isNetworkError || attempt === maxRetries) {
        throw error
      }
      
      const backoffMs = Math.min(1000 * Math.pow(2, attempt), 10000)
      console.log(`⚠️  [BULK WRITE] Error de conexión (intento ${attempt}/${maxRetries}), reintentando en ${backoffMs}ms...`)
      await new Promise(resolve => setTimeout(resolve, backoffMs))
    }
  }
  
  throw lastError
}
