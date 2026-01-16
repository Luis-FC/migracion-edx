import { MongoClient } from 'mongodb'
import fs from 'fs'
import path from 'path'
import axios from 'axios'
import 'dotenv/config'
import pLimit from 'p-limit'
import winston from 'winston'

const {
  MONGO_URI,
  API_KEY,
  DRY_RUN
} = process.env

const API_URL = 'https://bigdata.edxsolutions.com/api/dev/upload_documents/';
const EP_SUPPLEMENTARY_DOCS = 'supplementary_docs';
const EP_INVOICE = 'invoice'
const CONCURRENCY = 3;
const limit = pLimit(CONCURRENCY);

// LOGGER
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.File({ filename: 'errores.log', level: 'error' }),
    new winston.transports.File({ filename: 'procesos.log' }),
    new winston.transports.Console()
  ]
})

function esRFC(nombre) {
  return /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(nombre)
}

function toBase64(ruta) {
  return fs.readFileSync(ruta).toString('base64')
}

function tipoDoc(nombre) {
  if (nombre.endsWith('.pdf')) return 'pdf'
  if (nombre.endsWith('.xml')) return 'acknowledgement'
  return 'other'
}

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
    }

    throw err
  }
}

function obtenerSourceValido(sources) {

  if (!Array.isArray(sources)) return null

  // prioridad 001
  const s001 = sources.find(s => s.type === '001')
  if (s001) return s001

  // fallback 000
  const s000 = sources.find(s => s.type === '000')
  if (s000) return s000

  return null
}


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
    //TODO: Revisar status?
    //const apiResponse = await enviarAPI(EP_SUPPLEMENTARY_DOC, payloadSupplementaryDoc)

    const registro = {
      uuid: doc.uuid,
      dbOrigen,
      fileName,
      filePath,
      status: 'sent',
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
}

async function main() {

  const client = new MongoClient(MONGO_URI)
  await client.connect()

  logger.info('Conectado a Mongo')

  const admin = client.db().admin()
  const { databases } = await admin.listDatabases()

  //Todos los RFCs
  /*const rfcDBs = databases
    .map(d => d.name)
    .filter(esRFC)*/

  //RFC especifico
  const rfcDBs = ['AME750808D48']

  // BD HISTORIAL
  const historyDB = client.db('docs-migration')
  const historyCol = historyDB.collection('api_upload_history')

  const success = []
  const failed = []

  for (const dbName of rfcDBs) {

    logger.info(`--- ${dbName} ---`)
    //console.info(`--- ${dbName} ---`)

    const db = client.db(dbName)
    const col = db.collection('data')

    const docs = await col.find({
      fechaTimbrado: {
        $gte: new Date('2025-12-01T00:00:00.000Z'),
        $lte: new Date('2025-12-02T23:59:59.999Z')
      }
    }).toArray()

    for (const doc of docs) {

      const r = await limit(() =>
        procesarDoc(col, historyCol, doc, dbName)
      )

      if (!r) continue

      if (r.success)
        success.push(r.uuid)
      else
        failed.push(r.uuid)
    }
  }

  logger.info(`✔ SUCCESS (${success.length})`)
  logger.info(success)

  logger.error(`❌ FAILED (${failed.length})`)
  logger.error(failed)

  await client.close()
}

main()