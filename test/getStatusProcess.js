import 'dotenv/config'
import { MongoClient } from 'mongodb'

const mongoUri = 'mongodb://userreader:passwordUS3R3d3r2025@135.181.239.143:27019,46.4.107.125:27019,65.108.121.180:27019/'
let lastSnapshot = null
const INTERVAL_MINUTES = 10

async function startMonitor(rfcDBs = []) {
  const client = new MongoClient(mongoUri)
  await client.connect()

  console.info('Monitor iniciado')

  const run = async () => {
    console.clear()
    console.info(`Última actualización: ${new Date().toLocaleTimeString()}`)

    const current = await getMigrationStatus(rfcDBs, client)

    if (lastSnapshot) {
      const diffDocs =
        current.totalEnviados - lastSnapshot.totalEnviados

      const diffMinutes =
        (current.timestamp - lastSnapshot.timestamp) / 1000 / 60

      const rate =
        diffMinutes > 0 ? (diffDocs / diffMinutes).toFixed(2) : 0

      console.log('========= RESUMEN GLOBAL =========')
      console.log(`Periodo:    ${diffMinutes.toFixed(1)} min`)
      console.log(`Procesados: ${diffDocs}`)
      console.log(`Docs/min:   ${rate}`)
      console.log(`Total enviados: ${current.totalEnviados}`)
      console.log(`Total restantes: ${current.totalRestantes}`)
      console.log(`Total fallidos: ${current.totalFallidos}`)
      console.log('=================================')
    } else {
      console.log('Snapshot inicial tomado')
    }

    lastSnapshot = current
  }

  await run()
  setInterval(run, INTERVAL_MINUTES * 60 * 1000)
}

async function getMigrationStatus(rfcDBs = [], client) {
  const historyDB = client.db('docs-history-migration-prod')
  const historyCol = historyDB.collection('api_upload_history')

  const range = {
    start: '2025-11-01',
    end: '2025-12-31'
  }

  const snapshot = {
    timestamp: new Date(),
    totalEnviados: 0,
    totalRestantes: 0,
    totalFallidos: 0,
    porRFC: {}
  }

  for (const rfcDB of rfcDBs) {
    const enviados = await historyCol.countDocuments({
      dbOrigen: rfcDB,
      status: 'sent'
    })

    const fallidos = await historyCol.countDocuments({
      dbOrigen: rfcDB,
      status: { $ne: 'sent' }
    })

    const db = client.db(rfcDB)
    const col = db.collection('data')

    const totales = await col.countDocuments({
      fechaTimbrado: {
        $gte: new Date(`${range.start}T00:00:00.000Z`),
        $lte: new Date(`${range.end}T23:59:59.999Z`)
      }
    })

    const restantes = totales - enviados

    // ===== LOG POR RFC =====
    console.log(`--------- ${rfcDB} ---------`)
    console.log(`Totales:   ${totales}`)
    console.log(`Enviados:  ${enviados}`)
    console.log(`Fallidos:  ${fallidos}`)
    console.log(`Restantes: ${restantes}`)
    console.log('')

    snapshot.totalEnviados += enviados
    snapshot.totalRestantes += restantes
    snapshot.totalFallidos += fallidos
    snapshot.porRFC[rfcDB] = { totales, enviados, fallidos, restantes }
  }

  return snapshot
}

startMonitor(['AME750808D48','FBE9110215Z3','CPM110719SG3','ISA950810229','NME021223398'])