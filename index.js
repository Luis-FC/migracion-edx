import { MongoClient } from 'mongodb'
import 'dotenv/config'
import pLimit from 'p-limit'
import express from 'express'

import { procesarDoc } from './src/processor.js'
import { register } from './src/metrics.js'
import { apiStats } from './src/api.js'
import { fileReadStats } from './src/helper.js'

const {
  MONGO_URI
} = process.env

<<<<<<< HEAD
const API_URL = 'https://bigdata.edxsolutions.com/api/dev/upload_documents/';
const EP_SUPPLEMENTARY_DOCS = 'supplementary_docs';
const EP_INVOICE = 'invoice'
const CONCURRENCY = 3;
const limit = pLimit(CONCURRENCY);
=======
const CONCURRENCY = 30
const BATCH_SIZE = CONCURRENCY * 2.5
const CURSOR_BATCH = CONCURRENCY * 3
const BULK = 500
>>>>>>> codFuncional

const limit = pLimit(CONCURRENCY)
const RUN_ID = new Date()
/* ===== PROMETHEUS ===== */

const app = express()
app.get('/metrics', async (_, res) => {
  res.set('Content-Type', register.contentType)
  res.end(await register.metrics())
})

app.listen(3000, () =>
  console.log('📡 Metrics en http://localhost:3000/metrics')
)

/* ===== BULK ===== */

let buffer = []

<<<<<<< HEAD
async function enviarAPI(endpoint, payload, intento = 1) {

  if (DRY_RUN === 'true') {
    logger.info(`[DRY-RUN] Simulado envío`)
    return { simulated: true }
  }

  try {
    return await axios.post(API_URL+endpoint, payload, {
      headers: {
        'X-API-Key': API_KEY,
        'Content-Type': 'application/json'
      },
      timeout: 30000
    })
  }
  catch (err) {

    if (intento <= 3) {
      logger.warn(`Reintento ${intento}`)
      return enviarAPI(endpoint, payload, intento + 1)
=======
async function registrarBulk(col, data) {
  buffer.push({
    updateOne: {
      filter: { uuid: data.uuid, dbOrigen: data.dbOrigen },
      update: { $set: { ...data, fecha: new Date() } },
      upsert: true
>>>>>>> codFuncional
    }
  })

  if (buffer.length >= BULK) {
    await col.bulkWrite(buffer, { ordered: false })
    buffer = []
  }
}

/* ===== UTILS ===== */

async function cargarUuidsEnviados(historyCol, dbOrigen, dateFrom, dateTo) {
  const cursor = historyCol.find(
    {
      dbOrigen,
      fechaTimbrado: { $gte: dateFrom, $lte: dateTo },
      $or: [{ status: "sent" }, { "error.errorId": 1 }]
    },
    { projection: { uuid: 1 } }
  )

  const set = new Set()
  for await (const d of cursor)
    set.add(d.uuid)

  return set
}

/* ===== ESTADO ===== */

<<<<<<< HEAD
async function procesarDoc(col, historyCol, doc, dbOrigen) {

  const source = obtenerSourceValido(doc.sources)

  if (!source) {

    const registro = {
      uuid: doc.uuid,
      dbOrigen,
      fileName: null,
      filePath: null,
      status: 'failed',
      apiResponse: null,
      error: 'Sin source válido',
      fecha: new Date()
    }

    await historyCol.insertOne(registro)

    logger.warn(`Sin source válido para ${doc.uuid}`)
    return { uuid: doc.uuid, success: false }
  }

  const { filePath, fileName } = source
  const ruta = path.join(filePath, fileName)

  if (!fs.existsSync(ruta)) {

    const registro = {
      uuid: doc.uuid,
      dbOrigen,
      fileName,
      filePath,
      status: 'failed',
      apiResponse: null,
      error: 'Archivo no existe',
      fecha: new Date()
    }

    await historyCol.insertOne(registro)

    logger.error(`No existe ruta para: ${doc.uuid}`)
    return { uuid: doc.uuid, success: false }
  }

  const base64 = toBase64(ruta)
  const tipo = tipoDoc(fileName)

  const docAPI = {
    document_type: tipo,
    document_data: base64
  }

  if (tipo === 'other') {
    docAPI.document_extension = path.extname(fileName)
    docAPI.document_name = fileName
  }

  const payloadSupplementaryDoc = {
    invoice_uuid: doc.uuid,
    documents: [docAPI]
  }
  const payloadInvoice = {
    entry_point: "emision",
    documents: [
      {
        "document_type": 'xml',
        "document_data": docAPI.document_data
      },
    ]
  }

  logger.info(`Procesando: ${fileName}`)

  try {

    const apiResponse = await enviarAPI(EP_INVOICE,payloadInvoice)
    //const apiResponse = await enviarAPI(EP_SUPPLEMENTARY_DOC, payloadSupplementaryDoc)

    const registro = {
      uuid: doc.uuid,
      dbOrigen,
      fileName,
      filePath,
      status: 'success',
      apiResponse: apiResponse?.data || apiResponse,
      error: null,
      fecha: new Date()
    }

    await historyCol.insertOne(registro)

    logger.info(`✔ OK: ${fileName}`)

    return { uuid: doc.uuid, success: true }

  } catch (err) {

    const registro = {
      uuid: doc.uuid,
      dbOrigen,
      fileName,
      filePath,
      status: 'failed',
      apiResponse: err?.response?.data || null,
      error: err.message,
      fecha: new Date()
    }

    await historyCol.insertOne(registro)

    logger.error(`Error API: ${doc.uuid}`)

    return { uuid: doc.uuid, success: false }
  }
=======
const estado = {
  global: {
    totalDocs: 0,
    procesando: 0,
    enviados: 0,
    fallidos: 0,
    restantes: 0
  },
  porRfc: {}
>>>>>>> codFuncional
}

const processedTimestamps = []

/* ===== LOG CADA 5 MIN ===== */
const LOG_INTERVAL_MS = 5 * 60 * 1000
setInterval(() => {

  if (apiStats.count === 0) return

  const elapsedMin = (Date.now() - apiStats.startedAt) / 60000
  const apiAvg = apiStats.total / apiStats.count
  const docsPerMin = apiStats.count / elapsedMin

  console.info(`
📊 ===== RESUMEN API (últimos ${elapsedMin.toFixed(1)} min) =====
⏱️ Ultima actualización: ${new Date()}
📨 Total requests: ${apiStats.count.toLocaleString()}
⏱️ Latencia API (ms): min=${apiStats.min.toFixed(0)} | avg=${apiAvg.toFixed(0)} | max=${apiStats.max.toFixed(0)}
📉 Timeouts: ${apiStats.timeouts}
🚀 Docs/min: ${docsPerMin.toFixed(2)}
========================================
  `.trim())

  if (fileReadStats.count > 0) {
    const fileElapsedMin = (Date.now() - fileReadStats.startedAt) / 60000
    const fileAvg = fileReadStats.total / fileReadStats.count
    const filesPerMin = fileReadStats.count / fileElapsedMin

    console.info(`
📁 ===== RESUMEN LECTURA DE ARCHIVOS =====
📂 Total archivos leídos: ${fileReadStats.count.toLocaleString()}
⏱️ Latencia Lectura (ms): min=${fileReadStats.min.toFixed(0)} | avg=${fileAvg.toFixed(0)} | max=${fileReadStats.max.toFixed(0)}
🚀 Archivos/min: ${filesPerMin.toFixed(2)}
========================================
    `.trim())
  }

  function progressBar(percent, size = 20) {
    const safePercent = Math.max(0, Math.min(100, percent))
    const filled = Math.round((safePercent / 100) * size)
    const empty = size - filled

    return '█'.repeat(filled) + '░'.repeat(empty)
  }


  const resumenLineas = []

  for (const [rfc, s] of Object.entries(estado.porRfc)) {

    const procesados =
      s.enviados +
      s.fallidos +
      s.omitidos

    const restantes = s.totalDocs - procesados

    const percent =
      s.totalDocs === 0
        ? 0
        : (procesados / s.totalDocs) * 100

    const bar = progressBar(percent)

    resumenLineas.push(
      `${rfc}  ${bar}  ${percent.toFixed(1)}%  (${procesados.toLocaleString()} / ${s.totalDocs.toLocaleString()})  [pendientes: ${restantes.toLocaleString()} | omitidos: ${s.omitidos.toLocaleString()}]`
    )

  }

  console.info(`
===== Totales x RFC =====
${resumenLineas.join('\n')}
========================================
`)

}, LOG_INTERVAL_MS)


/* ===== MAIN ===== */
const rfcDBs = [
  /*"AME750808D48", "FBE9110215Z3",*/ "NME021223398", "ICR9305317G4", "SME970819KD6", "AAI580414GA9",
  "ECO8703238B9", "VIT970211ES7", "MED011012TD4", "CIM520117TG0", "EOT631205877", "AIN7902166C7",
  "VAR201016HL6", "AME6402291W3", "AIP900419FI1", "CLM9407017W4", "OCA150224QK0", "EUR170922SC0",
  "GPM9510126V6", "VPM5507058M9", "EPM811006HH2", "SMC9002172M8", "BAX871207MN3", "PEG170907426",
  "SES9008294DA", "KLA080704AKA", "IAL421117H86", "CIN150902UZ2", "NME900531HM0", "MOP1203275Y6",
  "CAM061021VD9", "OBR010723IT7", "EMG8107176LA", "CUA971210528", "ETR070911MS5", "SCM0012123D6",
  "IME920422SA6", "GID980420814", "EMS810717R34", "JCA160118586", "SCM940225J71", "PCD730301VB5",
  "VEN201019HU2", "PCM890601UH9", "IRA710720365", "CMA581216GV7", "RIN9508306P8", "FFV1712114C1",
  "SRE090617LY0", "EMQ180709H52", "HBA120524QMA", "SSE960828J41", "VVA201016H67", "GME0509285X2",
  "GAQ7606172A6", "HQU100513C37", "APL1202014C3", "SIA021205898", "CME9507123M7", "HPN970801A42",
  "SHM060208GS2", "SIP180820974", "CCA130625GE2", "HIR1801156D9", "OMB1803283A3", "JBU171219MJ6",
  "EML1310312I8", "MSM981208FQ5", "IIA951221LQA", "ARH070525P38", "TGP080515DP9", "ATM130404IM9",
  "BME0205275KA", "SVP2010167P5", "PSE001026IZ6", "CME140901UI8", "EBO210618HL9", "SGA080226I82",
  "OHC041202F74", "EPM9903027I6", "FME690614M49", "CPA150831D6A", "SNR751223Q91", "EMP1310318A0",
  "IME1505074CA", "FAM810519GZ3", "PIP971126P48", "BLM931201480", "IIM9412153N4", "AIH2207265R5",
  "PMM1907275A1", "AHM0706082G7", "VCO200921II7", "IIV870529H8A", "INV9901016E6", "RPX200812C8A",
  "BMA090701AD4", "OHS010606TZ8", "AME981023BY5", "PSO880407SN0", "CIT060821TU1", "HIM661103F1A",
  "OSU010110QS5", "HIM9409125M0", "GET110812D77", "EAD021205J94", "STC9407299V2", "CRE130227CQ8",
  "NWM070313D63", "NWM150225DV6", "PRI840509I96", "VIT800328HB5", "OHR181123CG6", "TST210622TW9",
  "VVM200921JN2", "PAD021205CS6", "CAL171010US4", "EAA210618ML1", "INF960111P76", "PES911018R76",
  "AER9311171Q0", "GAR071025751", "NWM170914EK0", "SSE210623HD3", "RAD021205SC9", "GAN791019G50",
  "ADA080313E56", "NWM130723DE3", "LOG210630PD4", "NWM130410D94", "PMZ100913SU4", "GGM120829752",
  "VPL100902Q56", "GAC650608AM5", "MEN130409NZ1", "GSE050704460", "DMI820312M42", "TNR040705LK2",
  "ALB180405AZ5", "MRE0511211H1", "STA010809NI7", "VAU2110138X3", "GAM230329V64", "VTO870123NU6",
  "GAC030306PE3", "RAC9509049G1", "MSU110615736", "SPG020614JW3", "SCO0102268GA", "ARE010406T55",
  "ACC170207FF1", "EVA021011TD5", "LHH241129EQ3", "AME2406058U2", "GRC920714CG2", "BME011010JA8",
  "CSE140703QV7", "CPQ981211R54", "IGE970318M56", "NWM140408DL0", "GON800318I3A", "ILU130626RH4",
  "CCM161220TB2", "CRP6901076S1", "RCR691215RD9", "RXH950824LS6", "RXH141210A90", "RAL9204231B4",
  "RFM700612QP5", "RXH1412106U1", "RXC1412102W4", "RXP141210TQ1", "RXL1412104T2", "RXH1412107H4",
  "ROO6806289C6", "RXS141210K27", "RXE1412103C1", "RXH1412103I3", "RXH1412108J8", "RXH141210CM1",
  "RXE1412105VA", "RXS141210RV0", "RXH870810254", "RXH141210GG1", "RXE1412106EA", "RXI1412108V5",
  "RXQ141210RC5", "RPO62060722A", "RXE141210Q91", "CRT840407RJ7", "XFM810330QM6", "DPM000525554",
  "RVA940520PG8", "BRO831227U7A", "ORO830923NA6", "BCO011019285", "RPA581029F33", "GRP0007266W7",
  "SCE900724PR2", "RXA1412106Z6", "RXV141210KN1", "VTS1307126Y0"
]
const dateFrom = new Date('2025-09-01T00:00:00Z')
const dateTo = new Date('2026-01-31T23:59:59Z')

async function main() {

  const client = new MongoClient(MONGO_URI)
  await client.connect()

  const historyCol = client
    .db('docs-history-migration-prod')
    .collection('api_upload_history')

  const omittedStats = {}

<<<<<<< HEAD
  const rfcDBs = ['AAGB980924BX7']

  // BD HISTORIAL
  const historyDB = client.db('docs-migration')
  const historyCol = historyDB.collection('api_upload_history')

  const success = []
  const failed = []

=======
>>>>>>> codFuncional
  for (const dbName of rfcDBs) {

    omittedStats[dbName] = { historial: 0, otros: 0 }

    const col = client.db(dbName).collection('data')

<<<<<<< HEAD
    const docs = await col.find({
      fechaTimbrado: {
        $gte: new Date('2024-02-01'),
        $lte: new Date('2024-02-29')
      }
    }).limit(2).toArray()
=======
    const filtro = {
      fechaTimbrado: {
        $gte: dateFrom,
        $lte: dateTo
      }
    }
>>>>>>> codFuncional

    const totalDocs = await col.countDocuments(filtro)
    const enviadosSet = await cargarUuidsEnviados(
      historyCol,
      dbName,
      dateFrom,
      dateTo
    )

<<<<<<< HEAD
      const r = await limit(() =>
        procesarDoc(col, historyCol, doc, dbName)
      )
=======
>>>>>>> codFuncional

    estado.porRfc[dbName] = {
      totalDocs,
      procesando: 0,
      enviados: 0,
      fallidos: 0,
      omitidos: enviadosSet.size,
      restantes: totalDocs - enviadosSet.size
    }


    estado.global.totalDocs += totalDocs
    estado.global.restantes += estado.porRfc[dbName].restantes

    const cursor = col.find(filtro, {
      noCursorTimeout: true,
      batchSize: CURSOR_BATCH
    })

    let tareas = []

    console.info(`📅 Rango activo: ${dateFrom.toISOString()} → ${dateTo.toISOString()}`)


    try {
      for await (const doc of cursor) {

        if (enviadosSet.has(doc.uuid)) {
          omittedStats[dbName].historial++
          continue
        }

        tareas.push(
          limit(async () => {
            await procesarDoc(
              historyCol,
              doc,
              dbName,
              registrarBulk,
              estado,
              processedTimestamps
            )
          })
        )

        if (tareas.length >= BATCH_SIZE) {
          await Promise.all(tareas)
          tareas = []
        }
      }

      if (tareas.length)
        await Promise.all(tareas)

    } finally {
      await cursor.close()

      const stats = omittedStats[dbName]
      const pct = ((stats.historial / totalDocs) * 100).toFixed(2)
      console.info(`🧠 RFC ${dbName}: ${stats.historial.toLocaleString()} docs omitidos (${pct}%)`)
    }
  }
<<<<<<< HEAD

  logger.info(`✔ SUCCESS (${success.length})`)
  logger.info(success)
=======
>>>>>>> codFuncional

  if (buffer.length)
    await historyCol.bulkWrite(buffer, { ordered: false })

  await client.close()
  console.log('🎉 MIGRACIÓN TERMINADA')
  process.exit(0)
}

main().catch(err => {
  console.error('💥 ERROR FATAL', err)
  process.exit(1)
})