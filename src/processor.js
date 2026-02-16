import {
  docsProcessed,
  docsSent,
  docsFailed,
  docsInProgress,
  fileReadLatency,
  docProcessingLatency
} from './metrics.js'

import { enviarAPI } from './api.js'
import { obtenerSourcePorTipo, leerBase64Seguro, leerArchivosParalelo } from './helper.js'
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

export async function procesarDoc(
  historyCol,
  doc,
  dbOrigen,
  registrarBulk,
  estado,
  processedTimestamps
) {

  docsInProgress.inc()
  await validarCircuit()

  const docProcessingStart = Date.now()
  const fileReadStart = Date.now()
  
  // Leer XML y PDF en paralelo
  const { xmlBase64, pdfBase64 } = await leerArchivosParalelo(doc.sources)
  
  const fileReadTime = Date.now() - fileReadStart
  fileReadLatency.observe(fileReadTime)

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

  if (xmlBase64) {
    // Log temporal para verificar
    const xmlPreview = xmlBase64.substring(0, 50)
    const xmlDecoded = Buffer.from(xmlBase64, 'base64').toString('utf8', 0, 100)
    logger.info(`🔍 [DEBUG] XML Base64 length=${xmlBase64.length} preview=${xmlPreview}`)
    logger.info(`🔍 [DEBUG] XML Decoded preview=${xmlDecoded}`)
    
    payload.documents.push({ document_type: 'xml', document_data: xmlBase64 })
  }

  if (pdfBase64) {
    // Log temporal para verificar
    const pdfPreview = pdfBase64.substring(0, 50)
    const pdfDecoded = Buffer.from(pdfBase64, 'base64').toString('utf8', 0, 20)
    logger.info(`🔍 [DEBUG] PDF Base64 length=${pdfBase64.length} preview=${pdfPreview}`)
    logger.info(`🔍 [DEBUG] PDF Decoded preview=${pdfDecoded}`)
    
    payload.documents.push({ document_type: 'pdf', document_data: pdfBase64 })
  }

  try {

    const response = await enviarAPI(EP_INVOICE, payload, doc.uuid)

    docsSent.inc()
    failCount = 0

    estado.porRfc[dbOrigen].enviados++
    estado.global.enviados++

    // Extraer job_id y status de la respuesta del API
    const jobId = response?.data?.job_id || null
    const jobStatus = response?.data?.status || null

    await registrarBulk(historyCol, {
      uuid: doc.uuid,
      dbOrigen,
      fechaEmision: doc.fechaEmision,
      fechaTimbrado: doc.fechaTimbrado,
      xmlExiste: !!xmlBase64,
      pdfExiste: !!pdfBase64,
      status: 'sent',
      apiResponse: {
        jobId,
        jobStatus
      }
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