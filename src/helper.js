import fs from 'fs'
import path from 'path'
import { config } from './config.js'

export const fileReadStats = {
  min: Infinity,
  max: 0,
  total: 0,
  count: 0,
  startedAt: Date.now(),
  cacheHits: 0,
  cacheMisses: 0
}

// Cache simple LRU para archivos repetidos
const fileCache = new Map()
let cacheKeys = []

function addToCache(key, value, maxSize) {
  if (fileCache.size >= maxSize) {
    const oldestKey = cacheKeys.shift()
    fileCache.delete(oldestKey)
  }
  fileCache.set(key, value)
  cacheKeys.push(key)
}

export function clearFileCache() {
  fileCache.clear()
  cacheKeys = []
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
  
  // Verificar caché primero
  if (fileCache.has(ruta)) {
    fileReadStats.cacheHits++
    return fileCache.get(ruta)
  }
  
  fileReadStats.cacheMisses++
  const start = Date.now()
  
  try {
    // Usar access en lugar de existsSync (async)
    await fs.promises.access(ruta, fs.constants.R_OK)
    const result = await toBase64Async(ruta)
    
    const ms = Date.now() - start
    
    fileReadStats.min = Math.min(fileReadStats.min, ms)
    fileReadStats.max = Math.max(fileReadStats.max, ms)
    fileReadStats.total += ms
    fileReadStats.count++
    
    // Agregar al caché
    addToCache(ruta, result, config.fileCacheSize)
    
    return result
  } catch {
    return null
  }
}

// Función para leer múltiples archivos en paralelo
export async function leerArchivosParalelo(sources) {
  const xmlSource = obtenerSourcePorTipo(sources, '001')
  const pdfSource = obtenerSourcePorTipo(sources, '002')
  
  const [xmlBase64, pdfBase64] = await Promise.all([
    leerBase64Seguro(xmlSource),
    leerBase64Seguro(pdfSource)
  ])
  
  return { xmlBase64, pdfBase64 }
}