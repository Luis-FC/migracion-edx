import axios from 'axios'
import 'dotenv/config'
import { apiLatency } from './metrics.js'
import { logger } from './logger.js'

const { API_KEY, DRY_RUN } = process.env
//const API_URL = 'https://bigdata-prod.edxsolutions.com/upload_documents/'
const API_URL = "http://10.0.0.13:8000/"

// ======== STATS EN MEMORIA ========
export const apiStats = {
  min: Infinity,
  max: 0,
  total: 0,
  count: 0,
  timeouts: 0,
  consecutiveTimeouts: 0,
  startedAt: Date.now()
}

const TIMEOUT_MS = 10000
const ZOMBIE_THRESHOLD = 5

const sleep = ms => new Promise(r => setTimeout(r, ms))

export async function enviarAPI(endpoint, payload, uuid, intento = 1) {

  if (DRY_RUN === 'true') {
    logger.info(`🧪 [API] DRY_RUN activo endpoint=${endpoint}`)
    return { simulated: true }
  }

  logger.info(`📡 [API] Consumiendo endpoint=${endpoint} intento=${intento}`)

  const stopTimer = apiLatency.startTimer()
  const start = Date.now()

  try {
    const url = API_URL+endpoint
    const resp = await axios.post(url, payload, {
      headers: {
        'X-API-Key': API_KEY,
        'Content-Type': 'application/json'
      },
      timeout: TIMEOUT_MS
    })

    apiStats.consecutiveTimeouts = 0

    logger.info(
      `✅ [API] Respuesta recibida endpoint=${endpoint} status=${resp.status}`
    )

    return resp

  } catch (err) {
    const status = err.response?.status || 'SIN_RESPUESTA'
    const msg = err.response?.data?.detail[0]?.msg || err.message || 'ERROR_DESCONOCIDO'
    const isTimeout = err.code === 'ECONNABORTED'

    if (isTimeout) {
      apiStats.timeouts++
      apiStats.consecutiveTimeouts++
    }

    console.error(
      `❌ [API] Error uuid=${uuid} status=${status} mensaje: ${msg} intento=${intento}`
    )

    if (apiStats.consecutiveTimeouts >= ZOMBIE_THRESHOLD) {
      console.error(
        `🧟‍♂️ [API] POSIBLE API ZOMBIE: ${apiStats.consecutiveTimeouts} timeouts consecutivos`
      )
    }

    if (intento <= 5 && (isTimeout || err.response?.status >= 500)) {
      const backoff = 2 ** intento * 1000
      logger.warn(`⏳ [API] Reintentando en ${backoff / 1000}s`)
      await sleep(backoff)
      return enviarAPI(endpoint, payload, uuid, intento + 1)
    }

    throw err

  } finally {
    const ms = Date.now() - start

    apiStats.min = Math.min(apiStats.min, ms)
    apiStats.max = Math.max(apiStats.max, ms)
    apiStats.total += ms
    apiStats.count++

    logger.info(
      `⏱️ [API] Tiempo de espera: ${(ms / 1000).toFixed(2)} segundos`
    )

    stopTimer()
  }
}