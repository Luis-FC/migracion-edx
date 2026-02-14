import { parentPort } from 'worker_threads'
import fs from 'fs'

// Worker thread para lectura de archivos
parentPort.on('message', async ({ filePath }) => {
  try {
    // Leer como buffer binario y convertir a base64 para evitar problemas de encoding
    const buffer = await fs.promises.readFile(filePath)
    const data = buffer.toString('base64')
    parentPort.postMessage({ data })
  } catch (error) {
    parentPort.postMessage({ error: error.message })
  }
})
