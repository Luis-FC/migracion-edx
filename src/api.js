import axios from 'axios'
import { apiLatency, apiCallLatency } from './metrics.js'
import { logger } from './logger.js'
import { config } from './config.js'

// ======== STATS EN MEMORIA ========
export const apiStats = {
  min: Infinity,
  max: 0,
  total: 0,
  count: 0,
  timeouts: 0,
  consecutiveTimeouts: 0,
  startedAt: Date.now(),
  // Nuevas métricas separadas
  singleCallMin: Infinity,
  singleCallMax: 0,
  singleCallTotal: 0,
  singleCallCount: 0
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

export async function enviarAPI(endpoint, payload, uuid, intento = 1) {

  if (config.dryRun) {
    logger.info(`🧪 [API] DRY_RUN activo endpoint=${endpoint}`)
    return { simulated: true }
  }

  logger.info(`📡 [API] Consumiendo endpoint=${endpoint} intento=${intento}`)

  const stopTimer = apiLatency.startTimer()
  const start = Date.now()
  const singleCallStart = Date.now()

  try {
    const url = config.apiUrl + endpoint
    const resp = await axios.post(url, payload, {
      headers: {
        'X-API-Key': config.apiKey,
        'Content-Type': 'application/json'
      },
      timeout: config.apiTimeout
    })

    const singleCallMs = Date.now() - singleCallStart
    
    // Métricas de llamada individual (sin reintentos)
    apiStats.singleCallMin = Math.min(apiStats.singleCallMin, singleCallMs)
    apiStats.singleCallMax = Math.max(apiStats.singleCallMax, singleCallMs)
    apiStats.singleCallTotal += singleCallMs
    apiStats.singleCallCount++
    apiCallLatency.observe(singleCallMs)

    apiStats.consecutiveTimeouts = 0

    logger.info(
      `✅ [API] Respuesta recibida endpoint=${endpoint} status=${resp.status} tiempo=${singleCallMs}ms`
    )

    return resp

  } catch (err) {
    const singleCallMs = Date.now() - singleCallStart
    const status = err.response?.status || 'SIN_RESPUESTA'
    const msg = err.response?.data?.detail[0]?.msg || err.message || 'ERROR_DESCONOCIDO'
    const isTimeout = err.code === 'ECONNABORTED'

    // Registrar tiempo de llamada fallida también
    apiStats.singleCallMin = Math.min(apiStats.singleCallMin, singleCallMs)
    apiStats.singleCallMax = Math.max(apiStats.singleCallMax, singleCallMs)
    apiStats.singleCallTotal += singleCallMs
    apiStats.singleCallCount++
    apiCallLatency.observe(singleCallMs)

    if (isTimeout) {
      apiStats.timeouts++
      apiStats.consecutiveTimeouts++
    } else {
      apiStats.consecutiveTimeouts = 0
    }

    logger.error(
      `❌ [API] Error uuid=${uuid} status=${status} mensaje: ${msg} intento=${intento}`
    )

    if (apiStats.consecutiveTimeouts >= config.zombieThreshold) {
      logger.error(
        `🧟‍♂️ [API] POSIBLE API ZOMBIE: ${apiStats.consecutiveTimeouts} timeouts consecutivos`
      )
    }

    if (intento <= config.maxRetries && (isTimeout || err.response?.status >= 500)) {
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

    stopTimer()
  }
}