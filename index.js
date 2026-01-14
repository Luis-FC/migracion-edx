process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0"

const { MongoClient } = require('mongodb')
const fs = require('fs')
const path = require('path')
const axios = require('axios')
require('dotenv').config()
const pLimit = require('p-limit')
const winston = require('winston')

const MONGO_URI = "****";
const API_KEY = "*****";
const DRY_RUN = true;

const API_URL = 'https://bigdata.edxsolutions.com/api/dev/upload_documents/supplementary_docs'
const CONCURRENCY = 3
const limit = pLimit(CONCURRENCY)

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

async function enviarAPI(payload, intento = 1) {

  if (DRY_RUN === true) {
    logger.info(`[DRY-RUN] Simulado envío`)
    return { simulated: true }
  }

  try {
    return await axios.post(API_URL, payload, {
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
      return enviarAPI(payload, intento + 1)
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


async function procesarDoc(col, doc) {

  const source = obtenerSourceValido(doc.sources)

  if (!source) {
    logger.warn(`Sin source válido para ${doc.uuid}`)
    return { uuid: doc.uuid, success: false }
  }

  const { filePath, fileName } = source
  const ruta = path.join(filePath, fileName)

  if (!fs.existsSync(ruta)) {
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

  const payload = {
    invoice_uuid: doc.uuid,
    issued_at: doc.fechaTimbrado?.split('T')[0],
    documents: [docAPI]
  }

  logger.info(`Procesando: ${fileName}`)

  const apiResponse = await enviarAPI(payload)

  if (!apiResponse) {
    return { uuid: doc.uuid, success: false }
  }

  logger.info(`✔ OK: ${fileName}`)

  return { uuid: doc.uuid, success: true }
}

async function main() {

  const client = new MongoClient(MONGO_URI)
  await client.connect()

  logger.info('Conectado a Mongo')

  const admin = client.db().admin()
  const { databases } = await admin.listDatabases()

  /*const rfcDBs = databases
    .map(d => d.name)
    .filter(esRFC)*/
  const rfcDBs = ['AAGB980924BX7'] // <-- TU BD DE PRUEBA


  const success = []
  const failed = []
  for (const dbName of rfcDBs) {

    logger.info(`--- ${dbName} ---`)

    const db = client.db(dbName)
    const col = db.collection('data')

    const docs = await col.find({}).limit(2).toArray()

    for (const doc of docs) {

      const r = await limit(() => procesarDoc(col, doc))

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