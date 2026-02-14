import fs from 'fs'
import { Worker } from 'worker_threads'
import { config } from './config.js'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// Pool de workers optimizado con round-robin y reutilización de workers
class FileReadPool {
  constructor(poolSize = 4) {
    this.poolSize = poolSize
    this.workers = []
    this.workerIndex = 0
    this.enabled = config.useFileWorkers
    this.pendingTasks = 0
  }

  async init() {
    if (!this.enabled) return
    
    // Crear workers solo si está habilitado
    for (let i = 0; i < this.poolSize; i++) {
      try {
        const workerPath = path.join(__dirname, 'fileWorker.js')
        const worker = new Worker(workerPath)
        
        // Configurar worker para reutilización
        worker.setMaxListeners(1000) // Permitir muchos listeners
        
        this.workers.push({
          worker,
          busy: false,
          taskCount: 0
        })
      } catch (err) {
        console.warn('⚠️ No se pudieron crear workers para lectura de archivos, usando modo single-thread')
        console.warn('   Error:', err.message)
        this.enabled = false
        this.workers = []
        break
      }
    }
    
    if (this.enabled && this.workers.length > 0) {
      console.log(`✅ Pool de ${this.workers.length} workers creado para lectura de archivos`)
    }
  }

  async readFile(filePath) {
    if (!this.enabled || this.workers.length === 0) {
      // Fallback a lectura normal optimizada
      return fs.promises.readFile(filePath, 'base64')
    }

    this.pendingTasks++
    
    return new Promise((resolve, reject) => {
      // Round-robin para distribuir carga
      const workerObj = this.workers[this.workerIndex]
      this.workerIndex = (this.workerIndex + 1) % this.workers.length
      
      const { worker } = workerObj
      workerObj.busy = true
      workerObj.taskCount++

      const handler = (msg) => {
        worker.off('message', handler)
        worker.off('error', errorHandler)
        workerObj.busy = false
        this.pendingTasks--
        
        if (msg.error) {
          reject(new Error(msg.error))
        } else {
          resolve(msg.data)
        }
      }

      const errorHandler = (err) => {
        worker.off('message', handler)
        worker.off('error', errorHandler)
        workerObj.busy = false
        this.pendingTasks--
        reject(err)
      }

      worker.once('message', handler)
      worker.once('error', errorHandler)
      worker.postMessage({ filePath })
    })
  }

  getStats() {
    if (!this.enabled) return null
    
    return {
      poolSize: this.poolSize,
      workersActive: this.workers.filter(w => w.busy).length,
      pendingTasks: this.pendingTasks,
      totalTasks: this.workers.reduce((sum, w) => sum + w.taskCount, 0)
    }
  }

  async destroy() {
    if (!this.enabled) return
    
    for (const workerObj of this.workers) {
      await workerObj.worker.terminate()
    }
    this.workers = []
  }
}

export const filePool = new FileReadPool(config.fileWorkerPoolSize)
