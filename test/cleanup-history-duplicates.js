import 'dotenv/config'
import { MongoClient } from 'mongodb'

/* ================= CONFIG ================= */

const MONGO_URI = 'mongodb://userreader:passwordUS3R3d3r2025@135.181.239.143:27019,46.4.107.125:27019,65.108.121.180:27019/'

const DB_NAME = 'docs-history-migration-prod'
const COL_NAME = 'api_upload_history'

const BATCH_DELETE_SIZE = 1000
const LOG_INTERVAL_MS = 2 * 60 * 1000 // 2 minutos

/* ========================================== */

let deleted = 0
let groups = 0
let startTime = Date.now()

/* ========= LOGGER CADA 2 MIN ============== */

function startLogger() {
  return setInterval(() => {
    const mins = ((Date.now() - startTime) / 60000).toFixed(1)

    console.log(`
⏱ ${mins} min
🗂 grupos duplicados procesados: ${groups}
🗑 borrados: ${deleted}
`)
  }, LOG_INTERVAL_MS)
}

/* ========================================== */

async function main() {
  const client = new MongoClient(MONGO_URI, {
    maxPoolSize: 20
  })

  await client.connect()

  console.log('🟢 Mongo conectado')

  const col = client.db(DB_NAME).collection(COL_NAME)

  const logger = startLogger()

  const cursor = col.aggregate(
    [
      {
        $group: {
          _id: { dbOrigen: "$dbOrigen", uuid: "$uuid" },
          ids: { $push: "$_id" },
          count: { $sum: 1 }
        }
      },
      {
        $match: { count: { $gt: 1 } }
      }
    ],
    {
      allowDiskUse: true,
      batchSize: 1000
    }
  )

  let bulk = []

  for await (const doc of cursor) {
    groups++

    // conservar el primero
    doc.ids.shift()

    for (const id of doc.ids) {
      bulk.push({
        deleteOne: { filter: { _id: id } }
      })
    }

    if (bulk.length >= BATCH_DELETE_SIZE) {
      const res = await col.bulkWrite(bulk, { ordered: false })
      deleted += res.deletedCount
      bulk = []
    }
  }

  if (bulk.length) {
    const res = await col.bulkWrite(bulk, { ordered: false })
    deleted += res.deletedCount
  }

  clearInterval(logger)

  console.log('\n✅ LIMPIEZA TERMINADA')
  console.log('Grupos duplicados:', groups)
  console.log('Borrados totales:', deleted)

  await client.close()
}

/* ========================================== */

main().catch(err => {
  console.error(err)
  process.exit(1)
})