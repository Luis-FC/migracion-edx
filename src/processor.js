import {
  docsProcessed,
  docsSent,
  docsFailed,
  docsInProgress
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

export async function procesarDoc(historyCol, doc, dbOrigen, registrarBulk) {

  docsInProgress.inc()

  await validarCircuit()

  const xmlSource = obtenerSourcePorTipo(doc.sources, '001')
  const pdfSource = obtenerSourcePorTipo(doc.sources, '002')

  const xmlBase64 = await leerBase64Seguro(xmlSource)
  const pdfBase64 = await leerBase64Seguro(pdfSource)

  if (!xmlBase64 && !pdfBase64) {
    docsFailed.inc()
    docsProcessed.inc()
    docsInProgress.dec()

    await registrarBulk(historyCol, {
      uuid: doc.uuid,
      dbOrigen,
      status: 'failed',
      error: 'Sin XML ni PDF'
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

    await enviarAPI(EP_INVOICE, payload)

    docsSent.inc()
    failCount = 0

    await registrarBulk(historyCol, {
      uuid: doc.uuid,
      dbOrigen,
      xmlExiste: !!xmlBase64,
      pdfExiste: !!pdfBase64,
      status: 'sent'
    })

  } catch (err) {
    docsFailed.inc()

    console.error('[API_ERROR]', {
      rfc,
      docId: doc._id,
      status: err.response?.status,
      message: err.message,
      data: err.response?.data
    })

    await historyCol.updateOne(
      { docId: doc._id },
      {
        $set: {
          status: 'FAILED',
          error: {
            status: err.response?.status,
            message: err.message,
            at: new Date()
          }
        }
      },
      { upsert: true }
    )
  }


  docsProcessed.inc()
  docsInProgress.dec()
}