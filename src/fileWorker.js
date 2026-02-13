import { parentPort } from 'worker_threads'
import fs from 'fs'

// Worker thread para lectura de archivos
parentPort.on('message', async ({ filePath }) => {
  try {
    const data = await fs.promises.readFile(filePath, 'base64')
    parentPort.postMessage({ data })
  } catch (error) {
    parentPort.postMessage({ error: error.message })
  }
})
