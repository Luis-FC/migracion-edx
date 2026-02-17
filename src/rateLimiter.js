/**
 * Rate Limiter para controlar requests al API
 * Implementa sliding window para límite de requests por segundo
 */
import { logger } from './logger.js'

export class RateLimiter {
  constructor(maxRequests, windowMs = 1000) {
    this.maxRequests = maxRequests
    this.windowMs = windowMs
    this.requests = []
  }

  async acquire() {
    const now = Date.now()
    
    // Limpiar requests fuera de la ventana
    this.requests = this.requests.filter(time => now - time < this.windowMs)
    
    // Si estamos en el límite, esperar
    if (this.requests.length >= this.maxRequests) {
      const oldestRequest = this.requests[0]
      const waitTime = this.windowMs - (now - oldestRequest)
      
      if (waitTime > 0) {
        //logger.info(`⏳ [RATE LIMIT] Esperando ${waitTime}ms (${this.requests.length}/${this.maxRequests} requests en ventana de ${this.windowMs}ms)`)
        await this.sleep(waitTime)
        return this.acquire() // Reintentar después de esperar
      }
    }
    
    // Registrar este request
    this.requests.push(now)
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms))
  }

  getStats() {
    const now = Date.now()
    const activeRequests = this.requests.filter(time => now - time < this.windowMs)
    
    return {
      current: activeRequests.length,
      max: this.maxRequests,
      windowMs: this.windowMs,
      available: this.maxRequests - activeRequests.length
    }
  }

  reset() {
    this.requests = []
  }
}
