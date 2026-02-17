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
import path from 'path'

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
  
  // Log detallado para debugging
  if (xmlBase64 || pdfBase64) {
    let xmlSource = obtenerSourcePorTipo(doc.sources, '001')
    if (!xmlSource) {
      xmlSource = obtenerSourcePorTipo(doc.sources, '000')
    }
    const pdfSource = obtenerSourcePorTipo(doc.sources, '002')
    
    logger.info(`📂 [LECTURA] uuid=${doc.uuid}`)
    if (xmlSource) {
      const xmlPath = path.join(xmlSource.filePath, xmlSource.fileName)
      logger.info(`   XML (tipo ${xmlSource.type}): ${xmlPath} | length=${xmlBase64?.length || 0}`)
    }
    if (pdfSource) {
      const pdfPath = path.join(pdfSource.filePath, pdfSource.fileName)
      logger.info(`   PDF (tipo ${pdfSource.type}): ${pdfPath} | length=${pdfBase64?.length || 0}`)
    }
  }
  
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
    payload.documents.push({ document_type: 'xml', document_data: xmlBase64 })
  }

  if (pdfBase64) {
    payload.documents.push({ document_type: 'pdf', document_data: pdfBase64 })
  }

  // Validar que document_type y contenido coincidan
  let validationError = null
  
  for (const docPayload of payload.documents) {
    const decoded = Buffer.from(docPayload.document_data, 'base64').toString('utf8', 0, 200)
    
    if (docPayload.document_type === 'xml') {
      // Validación más flexible para XML
      const isXML = 
        decoded.includes('<?xml') || 
        decoded.includes('<cfdi:') ||
        decoded.includes('<Comprobante') ||
        decoded.trim().startsWith('<')
      
      if (!isXML) {
        validationError = `document_type='xml' pero contenido NO es XML. Preview: ${decoded.substring(0, 100)}`
        logger.error(`❌ [VALIDACIÓN] UUID=${doc.uuid} ${validationError}`)
        break
      }
    } else if (docPayload.document_type === 'pdf') {
      if (!decoded.includes('%PDF')) {
        validationError = `document_type='pdf' pero contenido NO es PDF. Preview: ${decoded.substring(0, 100)}`
        logger.error(`❌ [VALIDACIÓN] UUID=${doc.uuid} ${validationError}`)
        break
      }
    }
  }
  
  // Si hay error de validación, registrar y salir
  if (validationError) {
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
      xmlExiste: !!xmlBase64,
      pdfExiste: !!pdfBase64,
      status: 'failed',
      error: {
        errorId: 2,
        mensaje: `Validación de payload fallida: ${validationError}`
      }
    })
    return
  }
  
  //logger.info(`✅ [VALIDACIÓN] Payload validado: ${payload.documents.length} documentos correctos`)

  try {

    const response = await enviarAPI(EP_INVOICE, payload, doc.uuid)

    docsSent.inc()
    failCount = 0

    estado.porRfc[dbOrigen].enviados++
    estado.global.enviados++

    // Extraer job_id y status de la respuesta del API
    const jobId = response?.data?.job_id || null
    const jobStatus = response?.data?.status || null

    // Crear resumen del payload (sin los datos base64 completos para no saturar la BD)
    const payloadSummary = {
      entry_point: payload.entry_point,
      documents: payload.documents.map(d => ({
        document_type: d.document_type,
        data_length: d.document_data.length,
        data_preview: d.document_data.substring(0, 50)
      }))
    }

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
      },
      payloadSent: payloadSummary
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