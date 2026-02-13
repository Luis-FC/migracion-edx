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
    await col.bulkWrite(buffer, { ordered: false })
    buffer.length = 0 // Más eficiente que buffer = []
  }
  
  return buffer
}
