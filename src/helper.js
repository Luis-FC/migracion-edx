import fs from 'fs'
import path from 'path'
import { config } from './config.js'
import { filePool } from './filePool.js'

export const fileReadStats = {
  min: Infinity,
  max: 0,
  total: 0,
  count: 0,
  startedAt: Date.now(),
  cacheHits: 0,
  cacheMisses: 0
}

// Cache LRU optimizado con Map para O(1) lookups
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

// Lectura optimizada con workers o fallback a fs.promises
async function leerArchivoOptimizado(ruta) {
  if (config.useFileWorkers) {
    return filePool.readFile(ruta)
  }
  // Leer como buffer binario y convertir a base64 para evitar problemas de encoding
  const buffer = await fs.promises.readFile(ruta)
  return buffer.toString('base64')
}

// Verificación rápida de existencia sin bloquear
async function archivoExiste(ruta) {
  try {
    await fs.promises.access(ruta, fs.constants.R_OK)
    return true
  } catch {
    return false
  }
}

export async function leerBase64Seguro(source) {
  if (!source) return null

  const ruta = path.join(source.filePath, source.fileName)
  
  // Verificar caché primero (O(1))
  if (fileCache.has(ruta)) {
    fileReadStats.cacheHits++
    return fileCache.get(ruta)
  }
  
  fileReadStats.cacheMisses++
  const start = Date.now()
  
  try {
    // Verificar existencia y leer en paralelo si es posible
    const existe = await archivoExiste(ruta)
    if (!existe) return null
    
    const result = await leerArchivoOptimizado(ruta)
    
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

// Lectura ultra-optimizada: XML y PDF en paralelo total
export async function leerArchivosParalelo(sources) {
  // Intentar obtener XML: primero '001', si no existe intentar '000'
  let xmlSource = obtenerSourcePorTipo(sources, '001')
  if (!xmlSource) {
    xmlSource = obtenerSourcePorTipo(sources, '000')
  }
  
  const pdfSource = obtenerSourcePorTipo(sources, '002')
  
  // Leer ambos archivos completamente en paralelo
  const [xmlBase64, pdfBase64] = await Promise.all([
    leerBase64Seguro(xmlSource),
    leerBase64Seguro(pdfSource)
  ])
  
  return { xmlBase64, pdfBase64 }
}

// Función para pre-cargar archivos en batch (lectura anticipada)
export async function precargarArchivos(docsBatch) {
  const promesas = []
  
  for (const doc of docsBatch) {
    if (!doc.sources) continue
    
    // Intentar obtener XML: primero '001', si no existe intentar '000'
    let xmlSource = obtenerSourcePorTipo(doc.sources, '001')
    if (!xmlSource) {
      xmlSource = obtenerSourcePorTipo(doc.sources, '000')
    }
    const pdfSource = obtenerSourcePorTipo(doc.sources, '002')
    
    if (xmlSource) {
      const ruta = path.join(xmlSource.filePath, xmlSource.fileName)
      if (!fileCache.has(ruta)) {
        promesas.push(leerBase64Seguro(xmlSource))
      }
    }
    
    if (pdfSource) {
      const ruta = path.join(pdfSource.filePath, pdfSource.fileName)
      if (!fileCache.has(ruta)) {
        promesas.push(leerBase64Seguro(pdfSource))
      }
    }
  }
  
  // Leer todos los archivos en paralelo masivo
  if (promesas.length > 0) {
    await Promise.allSettled(promesas)
  }
}