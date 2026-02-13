import {
  docsProcessed,
  docsSent,
  docsFailed,
  docsInProgress,
  fileReadLatency
} from './metrics.js'

import { enviarAPI } from './api.js'
import { obtenerSourcePorTipo, leerBase64Seguro } from './helper.js'

const EP_INVOICE = 'invoice'

let failCount = 0
const FAIL_LIMIT = 10
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function validarCircuit() {
  if (failCount >= FAIL_LIMIT) {
    console.error('⛔ Circuit breaker (5 min)')
    await sleep(300000)
    failCount = 0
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

  const fileReadStart = Date.now()
  
  const xmlSource = obtenerSourcePorTipo(doc.sources, '001')
  const pdfSource = obtenerSourcePorTipo(doc.sources, '002')

  const xmlBase64 = await leerBase64Seguro(xmlSource)
  const pdfBase64 = await leerBase64Seguro(pdfSource)
  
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

    await registrarBulk(historyCol, {
      uuid: doc.uuid,
      dbOrigen,
      fechaEmision: doc.fechaEmision,
      fechaTimbrado: doc.fechaTimbrado,
      status: 'failed',
      error: {
        errorId: 0,
        mensaje: err.message
      }
    })
  }

  docsProcessed.inc()
  docsInProgress.dec()

  estado.porRfc[dbOrigen].restantes--
  estado.global.restantes--

  processedTimestamps.push(Date.now())
}