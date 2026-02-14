import { leerArchivosParalelo } from './helper.js'
import { config } from './config.js'

/**
 * Pipeline optimizado: Lectura adelantada con buffer
 * 
 * Mantiene un buffer de documentos con archivos ya leídos,
 * listos para ser enviados al API inmediatamente.
 */
export class DocumentPipeline {
  constructor(bufferSize = 100) {
    this.bufferSize = bufferSize
    this.buffer = [] // Docs con archivos leídos
    this.reading = false
    this.finished = false
  }

  /**
   * Agrega documentos al pipeline para pre-lectura
   */
  async addDocuments(docs) {
    for (const doc of docs) {
      // Si el buffer está lleno, espera
      while (this.buffer.length >= this.bufferSize) {
        await this.sleep(10)
      }

      // Lee archivos en background
      this.readInBackground(doc)
    }
  }

  /**
   * Lee archivos en background y agrega al buffer
   */
  async readInBackground(doc) {
    try {
      const { xmlBase64, pdfBase64 } = await leerArchivosParalelo(doc.sources)
      
      // Agregar al buffer con archivos leídos
      this.buffer.push({
        doc,
        xmlBase64,
        pdfBase64,
        readAt: Date.now()
      })
    } catch (err) {
      // Si falla la lectura, agregar sin archivos
      this.buffer.push({
        doc,
        xmlBase64: null,
        pdfBase64: null,
        error: err.message
      })
    }
  }

  /**
   * Obtiene el siguiente documento listo (con archivos ya leídos)
   */
  async getNext() {
    // Espera hasta que haya un documento listo
    while (this.buffer.length === 0 && !this.finished) {
      await this.sleep(10)
    }

    if (this.buffer.length === 0) {
      return null // No hay más documentos
    }

    return this.buffer.shift()
  }

  /**
   * Obtiene el tamaño actual del buffer
   */
  getBufferSize() {
    return this.buffer.length
  }

  /**
   * Marca el pipeline como terminado
   */
  finish() {
    this.finished = true
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms))
  }
}
