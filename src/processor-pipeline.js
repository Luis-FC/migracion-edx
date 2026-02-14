import {
  docsProcessed,
  docsSent,
  docsFailed,
  docsInProgress,
  fileReadLatency,
  docProcessingLatency
} from './metrics.js'

import { enviarAPI } from './api.js'
import { config } from './config.js'
import { logger } from './logger.js'

const EP_INVOICE = 'invoice'

let failCount = 0
let circuitBreakerActive = false
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function validarCircuit() {
  if (failCount >= config.circuitBreakerThreshold && !circuitBreakerActive) {
    circuitBreakerActive = true
    const waitMin = config.circuitBreakerTimeout / 60000
    logger.error(`⛔ Circuit breaker activado: ${failCount} fallos. Esperando ${waitMin} min...`)
    await sleep(config.circuitBreakerTimeout)
    failCount = 0
    circuitBreakerActive = false
    logger.info('✅ Circuit breaker desactivado, reanudando...')
  }
}

/**
 * Procesa un documento que YA tiene los archivos leídos
 * (optimizado para pipeline)
 */
export async function procesarDocPipeline(
  historyCol,
  docData, // { doc, xmlBase64, pdfBase64, readAt }
  dbOrigen,
  registrarBulk,
  estado,
  processedTimestamps
) {

  docsInProgress.inc()
  await validarCircuit()

  const docProcessingStart = Date.now()
  
  // Los archivos YA están leídos, calcular tiempo de lectura
  const fileReadTime = docData.readAt ? Date.now() - docData.readAt : 0
  fileReadLatency.observe(fileReadTime)

  const { doc, xmlBase64, pdfBase64 } = docData

  if (!xmlBase64 && !pdfBase64) {
    docsFailed.inc()
    docsProcessed.inc()
    docsInProgress.dec()

    estado.porRfc[dbOrigen].fallidos++
    estado.global.fallidos++
    estado.porRfc[dbOrigen].restantes--
    estado.global.restantes--

    await registrarBulk(historyCol, {
      uuid: doc.uuid,
      dbOrigen,
      fechaEmision: doc.fechaEmision,
      fechaTimbrado: doc.fechaTimbrado,
      status: 'failed',
      error: {
        errorId: 1,
        mensaje: 'Sin archivos'
      }
    })
    return
  }

  const payload = {
    entry_point: 'emision',
    documents: []
  }

  if (xmlBase64)
    payload.documents.push({ document_type: 'xml', document_data: xmlBase64 })

  if (pdfBase64)
    payload.documents.push({ document_type: 'pdf', document_data: pdfBase64 })

  try {

    await enviarAPI(EP_INVOICE, payload, doc.uuid)

    docsSent.inc()
    failCount = 0

    estado.porRfc[dbOrigen].enviados++
    estado.global.enviados++

    await registrarBulk(historyCol, {
      uuid: doc.uuid,
      dbOrigen,
      fechaEmision: doc.fechaEmision,
      fechaTimbrado: doc.fechaTimbrado,
      xmlExiste: !!xmlBase64,
      pdfExiste: !!pdfBase64,
      status: 'sent'
    })

  } catch (err) {

    docsFailed.inc()
    failCount++

    estado.porRfc[dbOrigen].fallidos++
    estado.global.fallidos++

    const errorMsg = err.response?.data?.detail?.[0]?.msg || err.message || 'Error desconocido'
    
    await registrarBulk(historyCol, {
      uuid: doc.uuid,
      dbOrigen,
      fechaEmision: doc.fechaEmision,
      fechaTimbrado: doc.fechaTimbrado,
      status: 'failed',
      error: {
        errorId: 0,
        mensaje: errorMsg,
        statusCode: err.response?.status
      }
    })
  }

  docsProcessed.inc()
  docsInProgress.dec()

  estado.porRfc[dbOrigen].restantes--
  estado.global.restantes--

  const docProcessingTime = Date.now() - docProcessingStart
  docProcessingLatency.observe(docProcessingTime)

  processedTimestamps.push(Date.now())
}
