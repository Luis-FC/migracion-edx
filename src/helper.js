import fs from 'fs'
import path from 'path'

export const fileReadStats = {
  min: Infinity,
  max: 0,
  total: 0,
  count: 0,
  startedAt: Date.now()
}

export function obtenerSourcePorTipo(sources, tipo) {
  if (!Array.isArray(sources)) return null
  return sources.find(s => s.type === tipo) || null
}

async function toBase64Async(ruta) {
  return fs.promises.readFile(ruta, 'base64')
}

export async function leerBase64Seguro(source) {
  if (!source) return null

  const ruta = path.join(source.filePath, source.fileName)
  if (!fs.existsSync(ruta)) return null

  const start = Date.now()
  
  try {
    const result = await toBase64Async(ruta)
    const ms = Date.now() - start
    
    fileReadStats.min = Math.min(fileReadStats.min, ms)
    fileReadStats.max = Math.max(fileReadStats.max, ms)
    fileReadStats.total += ms
    fileReadStats.count++
    
    return result
  } catch {
    return null
  }
}