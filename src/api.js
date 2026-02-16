import axios from 'axios'
import { apiLatency, apiCallLatency } from './metrics.js'
import { logger } from './logger.js'
import { config } from './config.js'
import { RateLimiter } from './rateLimiter.js'

// Rate limiter para controlar requests por segundo
const rateLimiter = config.apiRateLimit > 0 
  ? new RateLimiter(config.apiRateLimit, 1000) // 1000ms = 1 segundo
  : null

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
  singleCallCount: 0,
  // Métricas de tamaño de payload
  payloadSizes: [],
  timeoutsBySize: { small: 0, medium: 0, large: 0 }
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

// Calcular timeout dinámico basado en tamaño del payload
function calcularTimeoutDinamico(payload) {
  const payloadStr = JSON.stringify(payload)
  const sizeKB = Buffer.byteLength(payloadStr, 'utf8') / 1024
  
  // Guardar estadística de tamaño
  apiStats.payloadSizes.push(sizeKB)
  if (apiStats.payloadSizes.length > 1000) {
    apiStats.payloadSizes.shift() // Mantener solo últimos 1000
  }
  
  // Timeout base + tiempo adicional por tamaño
  // Fórmula: baseTimeout + (sizeKB * msPerKB)
  const baseTimeout = config.apiTimeout
  const msPerKB = config.apiTimeoutPerKB || 50 // 50ms por KB por defecto
  
  let timeout = baseTimeout + (sizeKB * msPerKB)
  
  // Límites min/max
  const minTimeout = config.apiTimeoutMin || 5000
  const maxTimeout = config.apiTimeoutMax || 60000
  
  timeout = Math.max(minTimeout, Math.min(maxTimeout, timeout))
  
  // Clasificar por tamaño para estadísticas
  let sizeCategory = 'small'
  if (sizeKB > 500) sizeCategory = 'large'
  else if (sizeKB > 100) sizeCategory = 'medium'
  
  return { timeout, sizeKB, sizeCategory }
}

export async function enviarAPI(endpoint, payload, uuid, intento = 1) {

  if (config.dryRun) {
    logger.info(`🧪 [API] DRY_RUN activo endpoint=${endpoint}`)
    return { simulated: true }
  }

  // Aplicar rate limiting si está configurado
  if (rateLimiter) {
    await rateLimiter.acquire()
  }

  // Calcular timeout dinámico basado en tamaño del payload
  const { timeout, sizeKB, sizeCategory } = calcularTimeoutDinamico(payload)

  logger.info(`📡 [API] Consumiendo endpoint=${endpoint} intento=${intento} size=${sizeKB.toFixed(1)}KB timeout=${timeout}ms`)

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
      timeout: timeout  // Timeout dinámico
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
      `✅ [API] Respuesta recibida endpoint=${endpoint} status=${resp.status} tiempo=${singleCallMs}ms size=${sizeKB.toFixed(1)}KB`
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
      apiStats.timeoutsBySize[sizeCategory]++
      
      logger.error(
        `⏱️ [API] TIMEOUT uuid=${uuid} size=${sizeKB.toFixed(1)}KB timeout=${timeout}ms intento=${intento}`
      )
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