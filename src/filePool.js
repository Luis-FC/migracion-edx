import fs from 'fs'
import { Worker } from 'worker_threads'
import { config } from './config.js'

// Pool de workers para lectura de archivos en paralelo real
class FileReadPool {
  constructor(poolSize = 4) {
    this.poolSize = poolSize
    this.workers = []
    this.taskQueue = []
    this.activeWorkers = 0
    this.enabled = config.useFileWorkers
  }

  async init() {
    if (!this.enabled) return
    
    // Crear workers solo si está habilitado
    for (let i = 0; i < this.poolSize; i++) {
      try {
        const worker = new Worker('./src/fileWorker.js')
        this.workers.push(worker)
      } catch (err) {
        console.warn('⚠️ No se pudieron crear workers para lectura de archivos, usando modo single-thread')
        this.enabled = false
        break
      }
    }
  }

  async readFile(filePath) {
    if (!this.enabled) {
      // Fallback a lectura normal
      return fs.promises.readFile(filePath, 'base64')
    }

    return new Promise((resolve, reject) => {
      const worker = this.workers[this.activeWorkers % this.poolSize]
      this.activeWorkers++

      const handler = (msg) => {
        worker.off('message', handler)
        worker.off('error', errorHandler)
        this.activeWorkers--
        
        if (msg.error) {
          reject(new Error(msg.error))
        } else {
          resolve(msg.data)
        }
      }

      const errorHandler = (err) => {
        worker.off('message', handler)
        worker.off('error', errorHandler)
        this.activeWorkers--
        reject(err)
      }

      worker.on('message', handler)
      worker.on('error', errorHandler)
      worker.postMessage({ filePath })
    })
  }

  async destroy() {
    if (!this.enabled) return
    
    for (const worker of this.workers) {
      await worker.terminate()
    }
    this.workers = []
  }
}

export const filePool = new FileReadPool(config.fileWorkerPoolSize)
