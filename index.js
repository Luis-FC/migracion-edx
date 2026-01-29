import { MongoClient } from 'mongodb'
import 'dotenv/config'
import pLimit from 'p-limit'
import express from 'express'

import { procesarDoc } from './src/processor.js'
import { register } from './src/metrics.js'

const {
  MONGO_URI,
  BULK_SIZE
} = process.env

const CONCURRENCY = 15
const BATCH_SIZE = 50
const CURSOR_BATCH = 100

const BULK = Number(BULK_SIZE || 500)
const limit = pLimit(CONCURRENCY)

/* ===== METRICAS HUMANAS ===== */

let docsMinute = 0
let docsHour = 0

setInterval(() => {
  console.log(`📊 Docs/min: ${docsMinute}`)
  docsMinute = 0
}, 60_000)

setInterval(() => {
  console.log(`📈 Docs/hour: ${docsHour}`)
  docsHour = 0
}, 60 * 60_000)

/* ===== PROMETHEUS ===== */

const app = express()
app.get('/metrics', async (_, res) => {
  res.set('Content-Type', register.contentType)
  res.end(await register.metrics())
})

app.listen(3001, () =>
  console.log('📡 Metrics en http://localhost:3001/metrics')
)

/* ===== BULK ===== */

let buffer = []

async function registrarBulk(col, data) {

  buffer.push({
    updateOne: {
      filter: { uuid: data.uuid, dbOrigen: data.dbOrigen },
      update: { $set: { ...data, fecha: new Date() } },
      upsert: true
    }
  })

  if (buffer.length >= BULK) {
    await col.bulkWrite(buffer, { ordered: false })
    buffer = []
  }
}

/* ===== MAIN ===== */

async function main() {

  const client = new MongoClient(MONGO_URI)
  await client.connect()

  const historyCol = client
    .db('docs-history-migration-prod')
    .collection('api_upload_history')

  const rfcDBs = ['FBE9110215Z3','CPM110719SG3']

  for (const dbName of rfcDBs) {

    const col = client.db(dbName).collection('data')

    const filtro = {
      fechaTimbrado: {
        $gte: new Date('2025-11-01T00:00:00Z'),
        $lte: new Date('2025-12-31T23:59:59Z')
      }
    }

    const cursor = col.find(filtro, {
      noCursorTimeout: true,
      batchSize: CURSOR_BATCH
    })

    let tareas = []

    try {
      for await (const doc of cursor) {

        tareas.push(
          limit(async () => {
            await procesarDoc(historyCol, doc, dbName, registrarBulk)
            docsMinute++
            docsHour++
          })
        )

        if (tareas.length >= BATCH_SIZE) {
          await Promise.all(tareas)
          tareas = []
        }
      }
    } finally {
      await cursor.close()
    }

    if (tareas.length)
      await Promise.all(tareas)
  }

  if (buffer.length)
    await historyCol.bulkWrite(buffer, { ordered: false })

  await client.close()
  console.log('🎉 MIGRACIÓN TERMINADA')
}

main()