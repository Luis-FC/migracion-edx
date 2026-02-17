import { MongoClient } from 'mongodb'
import pLimit from 'p-limit'
import express from 'express'

import { procesarDoc } from './src/processor.js'
import { register } from './src/metrics.js'
import { apiStats } from './src/api.js'
import { fileReadStats, precargarArchivos } from './src/helper.js'
import { config } from './src/config.js'
import { cargarUuidsEnviados, registrarBulk as registrarBulkDB } from './src/db.js'
import { mongoStats, trackDocumentSkipped, getMongoStats } from './src/stats.js'
import { filePool } from './src/filePool.js'

const limit = pLimit(config.concurrency)
const RUN_ID = new Date()
/* ===== PROMETHEUS ===== */

const app = express()
app.get('/metrics', async (_, res) => {
  res.set('Content-Type', register.contentType)
  res.end(await register.metrics())
})

if (config.enableMetricsServer) {
  app.listen(config.metricsPort, () =>
    console.log(`📡 Servidor de métricas Prometheus en http://localhost:${config.metricsPort}/metrics`)
  )
} else {
  console.log('📊 Servidor de métricas desactivado (ENABLE_METRICS_SERVER=false)')
}

/* ===== BULK ===== */

let buffer = []

async function registrarBulk(col, data) {
  await registrarBulkDB(col, data, buffer, config.bulkSize)
}

/* ===== ESTADO ===== */

const estado = {
  global: {
    totalDocs: 0,
    procesando: 0,
    enviados: 0,
    fallidos: 0,
    restantes: 0
  },
  porRfc: {}
}

const processedTimestamps = []

// Limpieza periódica del array de timestamps
setInterval(() => {
  if (processedTimestamps.length > config.maxProcessedTimestamps) {
    const toRemove = processedTimestamps.length - config.maxProcessedTimestamps
    processedTimestamps.splice(0, toRemove)
    console.log(`🧹 Limpieza: ${toRemove} timestamps antiguos removidos`)
  }
}, 60000) // Cada minuto

/* ===== LOG CADA 5 MIN ===== */
setInterval(() => {

  if (apiStats.count === 0) return

  const elapsedMin = (Date.now() - apiStats.startedAt) / 60000
  const apiAvg = apiStats.total / apiStats.count
  const docsPerMin = apiStats.count / elapsedMin
  
  const singleCallAvg = apiStats.singleCallCount > 0 
    ? apiStats.singleCallTotal / apiStats.singleCallCount 
    : 0

  // Calcular tamaño promedio de payload
  const avgPayloadSize = apiStats.payloadSizes && apiStats.payloadSizes.length > 0
    ? apiStats.payloadSizes.reduce((a, b) => a + b, 0) / apiStats.payloadSizes.length
    : 0

  // Calcular métricas de archivos (fuera del if para usarlas después)
  const fileElapsedMin = (Date.now() - fileReadStats.startedAt) / 60000
  const fileAvg = fileReadStats.count > 0 ? fileReadStats.total / fileReadStats.count : 0
  const filesPerMin = fileReadStats.count > 0 ? fileReadStats.count / fileElapsedMin : 0
  const cacheHitRate = fileReadStats.cacheHits + fileReadStats.cacheMisses > 0
    ? ((fileReadStats.cacheHits / (fileReadStats.cacheHits + fileReadStats.cacheMisses)) * 100).toFixed(1)
    : 0

  const timeoutsBySize = apiStats.timeoutsBySize || { small: 0, medium: 0, large: 0 }

  console.info(`
📊 ===== RESUMEN API (últimos ${elapsedMin.toFixed(1)} min) =====
⏱️ Ultima actualización: ${new Date()}
📨 Total requests: ${apiStats.count.toLocaleString()}
⏱️ Latencia API TOTAL (con reintentos):
   min=${apiStats.min.toFixed(0)}ms | avg=${apiAvg.toFixed(0)}ms | max=${apiStats.max.toFixed(0)}ms
⏱️ Latencia API por LLAMADA (sin reintentos):
   min=${apiStats.singleCallMin.toFixed(0)}ms | avg=${singleCallAvg.toFixed(0)}ms | max=${apiStats.singleCallMax.toFixed(0)}ms
📞 Total llamadas individuales: ${apiStats.singleCallCount.toLocaleString()}
📦 Tamaño promedio payload: ${avgPayloadSize.toFixed(1)}KB
📉 Timeouts: ${apiStats.timeouts} (pequeños: ${timeoutsBySize.small}, medianos: ${timeoutsBySize.medium}, grandes: ${timeoutsBySize.large})
🚀 Docs/min: ${docsPerMin.toFixed(2)}
========================================
  `.trim())

  if (fileReadStats.count > 0) {
    const poolStats = filePool.getStats()
    const poolInfo = poolStats 
      ? ` | Workers: ${poolStats.workersActive}/${poolStats.poolSize} activos`
      : ''
    
    const fileDocsPerMin = filesPerMin / 2 // 2 archivos por documento
    
    console.info(`
📁 ===== RESUMEN LECTURA DE ARCHIVOS =====
📂 Total archivos leídos: ${fileReadStats.count.toLocaleString()} (${(fileReadStats.count / 2).toFixed(0)} documentos)
⏱️ Latencia Lectura (ms): min=${fileReadStats.min.toFixed(0)} | avg=${fileAvg.toFixed(0)} | max=${fileReadStats.max.toFixed(0)}
💾 Caché: ${fileReadStats.cacheHits.toLocaleString()} hits | ${fileReadStats.cacheMisses.toLocaleString()} misses | ${cacheHitRate}% hit rate${poolInfo}
🚀 Velocidad: ${filesPerMin.toFixed(2)} archivos/min (${fileDocsPerMin.toFixed(2)} docs/min)
⚡ Capacidad disponible: ${(fileDocsPerMin - docsPerMin).toFixed(0)} docs/min sobrantes
========================================
    `.trim())
  }

  const mStats = getMongoStats()
  if (mStats.documentsRead > 0) {
    console.info(`
🗄️ ===== RESUMEN MONGODB =====
📄 Documentos leídos: ${mStats.documentsRead.toLocaleString()}
⏭️ Documentos omitidos: ${mStats.documentsSkipped.toLocaleString()}
📦 Cursor fetches: ${mStats.cursorFetches.toLocaleString()}
💾 Datos transferidos: ${mStats.mbTransferred} MB
🚀 Docs/min: ${mStats.docsPerMin}
========================================
    `.trim())
  }

  // Análisis de cuellos de botella
  if (apiStats.count > 100 && fileReadStats.count > 100) {
    const fileDocsPerMin = filesPerMin / 2 // 2 archivos por doc
    const apiDocsPerMin = docsPerMin
    
    // Calcular porcentaje de tiempo en cada etapa
    const totalTimePerDoc = fileAvg * 2 + apiAvg // 2 archivos + 1 API call
    const filePct = ((fileAvg * 2) / totalTimePerDoc * 100).toFixed(1)
    const apiPct = (apiAvg / totalTimePerDoc * 100).toFixed(1)
    
    // Calcular capacidad TEÓRICA (si cada uno trabajara solo)
    const fileTheoreticalCapacity = config.concurrency / ((fileAvg * 2) / 1000) * 60 // docs/min
    const apiTheoreticalCapacity = config.concurrency / (apiAvg / 1000) * 60 // docs/min
    
    // Calcular capacidad sobrante
    const fileCapacitySurplus = fileDocsPerMin - apiDocsPerMin
    const fileSurplusPct = ((fileCapacitySurplus / apiDocsPerMin) * 100).toFixed(0)
    
    console.info(`
🔍 ===== ANÁLISIS DE CUELLO DE BOTELLA =====`)
    
    console.info(`
📊 Tiempo por Documento (Secuencial):
   Lectura: ${(fileAvg * 2).toFixed(0)}ms (${filePct}%)
   API: ${apiAvg.toFixed(0)}ms (${apiPct}%)
   Total: ${totalTimePerDoc.toFixed(0)}ms
   
💡 Throughput observado similar porque ambos usan tiempo total transcurrido`)
    
    console.info(`
📈 Throughput Observado (Tiempo Real = ${elapsedMin.toFixed(1)} min):
   Lectura: ${fileDocsPerMin.toFixed(0)} docs/min
   API: ${apiDocsPerMin.toFixed(0)} docs/min
   
⚡ Capacidad Teórica (CONC=${config.concurrency}, trabajando solos):
   Lectura: ${fileTheoreticalCapacity.toFixed(0)} docs/min
   API: ${apiTheoreticalCapacity.toFixed(0)} docs/min
   Ratio: ${(fileTheoreticalCapacity / apiTheoreticalCapacity).toFixed(1)}x`)
    
    if (fileDocsPerMin < apiDocsPerMin * 0.8) {
      console.warn(`
🔴 CUELLO DE BOTELLA: LECTURA
   Capacidad insuficiente para mantener ritmo del API
   
   Acciones:
   - Aumentar FILE_WORKER_POOL_SIZE a ${config.fileWorkerPoolSize * 2}
   - Verificar SSD (no HDD)
   - Aumentar FILE_CACHE_SIZE`)
    } else if (fileTheoreticalCapacity > apiTheoreticalCapacity * 2) {
      console.info(`
✅ CUELLO DE BOTELLA: API
   Lectura ${filePct}% del tiempo, API ${apiPct}% del tiempo
   Lectura ${(fileTheoreticalCapacity / apiTheoreticalCapacity).toFixed(1)}x más rápida que API
   
   Acciones:
   - Aumentar CONCURRENCY a ${Math.ceil(config.concurrency * 1.3)}
   - Optimizar API (latencia actual: ${apiAvg.toFixed(0)}ms)`)
    } else {
      console.info(`
✅ SISTEMA BALANCEADO
   Ambos componentes tienen capacidad similar`)
    }
    console.info(`========================================`)
  }

  function progressBar(percent, size = 20) {
    const safePercent = Math.max(0, Math.min(100, percent))
    const filled = Math.round((safePercent / 100) * size)
    const empty = size - filled

    return '█'.repeat(filled) + '░'.repeat(empty)
  }


  const resumenLineas = []

  for (const [rfc, s] of Object.entries(estado.porRfc)) {

    const procesados =
      s.enviados +
      s.fallidos +
      s.omitidos

    const restantes = s.totalDocs - procesados

    const percent =
      s.totalDocs === 0
        ? 0
        : (procesados / s.totalDocs) * 100

    const bar = progressBar(percent)

    resumenLineas.push(
      `${rfc}  ${bar}  ${percent.toFixed(1)}%  (${procesados.toLocaleString()} / ${s.totalDocs.toLocaleString()})  [pendientes: ${restantes.toLocaleString()} | omitidos: ${s.omitidos.toLocaleString()}]`
    )

  }

  console.info(`
===== Totales x RFC =====
${resumenLineas.join('\n')}
========================================
`)

}, config.logInterval)


/* ===== MAIN ===== */

// Soporte para múltiples instancias
const instanceId = parseInt(process.env.INSTANCE_ID || '1', 10)
const totalInstances = parseInt(process.env.TOTAL_INSTANCES || '1', 10)

// rfcDBs se obtendrá dinámicamente de MongoDB en main()
let rfcDBs = []
let myRFCs = []

const dateFrom = new Date('2025-01-01T00:00:00Z')
const dateTo = new Date('2025-12-31T23:59:59Z')

async function main() {

  // Inicializar pool de workers para lectura de archivos
  await filePool.init()

  const client = new MongoClient(config.mongoUri, {
    maxPoolSize: 50,
    minPoolSize: 10,
    maxIdleTimeMS: 300000, // 5 minutos
    socketTimeoutMS: 300000, // 5 minutos
    serverSelectionTimeoutMS: 30000, // 30 segundos
    heartbeatFrequencyMS: 10000, // 10 segundos
    keepAlive: true,
    keepAliveInitialDelay: 30000, // 30 segundos
    retryWrites: true,
    retryReads: true
  })
  
  console.log('🔌 Conectando a MongoDB...')
  await client.connect()
  console.log('✅ Conectado a MongoDB')

  // Obtener todas las bases de datos RFC dinámicamente
  console.log('📊 Obteniendo bases de datos RFC...')
  const allDBs = await client.db().admin().listDatabases()
  rfcDBs = allDBs.databases
    .filter(db => db.name.match(/^[A-Z0-9]{12,13}$/))
    .map(db => db.name)
    .slice(0, 1000) // Limitar a 1000 bases de datos
  
  console.log(`✅ Encontradas ${rfcDBs.length} bases de datos RFC`)

  // Filtrar RFCs para esta instancia
  myRFCs = totalInstances > 1
    ? rfcDBs.filter((_, index) => index % totalInstances === (instanceId - 1))
    : rfcDBs

  if (totalInstances > 1) {
    console.log(`\n🔀 Modo Multi-Instancia:`)
    console.log(`   Instancia: ${instanceId}/${totalInstances}`)
    console.log(`   RFCs asignados: ${myRFCs.length}/${rfcDBs.length}`)
    console.log(`   Total CONCURRENCY del sistema: ${config.concurrency * totalInstances}`)
    console.log(``)
  }

  const historyCol = client
    .db('docs-history-migration-prod')
    .collection('api_upload_history')

  const omittedStats = {}

  for (const dbName of myRFCs) {

    omittedStats[dbName] = { historial: 0, otros: 0 }

    const col = client.db(dbName).collection('data')

    const filtro = {
      fechaTimbrado: {
        $gte: dateFrom,
        $lte: dateTo
      }
    }

    const totalDocs = await col.countDocuments(filtro)
    const enviadosSet = await cargarUuidsEnviados(
      historyCol,
      dbName,
      dateFrom,
      dateTo
    )


    estado.porRfc[dbName] = {
      totalDocs,
      procesando: 0,
      enviados: 0,
      fallidos: 0,
      omitidos: enviadosSet.size,
      restantes: totalDocs - enviadosSet.size
    }


    estado.global.totalDocs += totalDocs
    estado.global.restantes += estado.porRfc[dbName].restantes

    const cursor = col.find(filtro, {
      noCursorTimeout: true,
      batchSize: config.cursorBatch,
      projection: {
        uuid: 1,
        sources: 1,
        fechaEmision: 1,
        fechaTimbrado: 1,
        _id: 0
      }
    })

    let tareas = []
    let docsBatch = [] // Para pre-carga

    console.info(`📅 Rango activo: ${dateFrom.toISOString()} → ${dateTo.toISOString()}`)


    try {
      for await (const doc of cursor) {
        mongoStats.documentsRead++

        if (enviadosSet.has(doc.uuid)) {
          omittedStats[dbName].historial++
          trackDocumentSkipped()
          continue
        }

        // Agregar a batch para pre-carga
        if (config.enablePrefetch) {
          docsBatch.push(doc)
          
          // Pre-cargar archivos cuando tengamos suficientes docs
          if (docsBatch.length >= config.prefetchBatchSize) {
            precargarArchivos(docsBatch.slice(0, config.prefetchBatchSize)).catch(() => {})
            docsBatch = docsBatch.slice(config.prefetchBatchSize)
          }
        }

        tareas.push(
          limit(async () => {
            await procesarDoc(
              historyCol,
              doc,
              dbName,
              registrarBulk,
              estado,
              processedTimestamps
            )
          })
        )

        if (tareas.length >= config.batchSize) {
          await Promise.all(tareas)
          tareas = []
        }
      }

      if (tareas.length)
        await Promise.all(tareas)

    } finally {
      await cursor.close()

      const stats = omittedStats[dbName]
      const pct = ((stats.historial / totalDocs) * 100).toFixed(2)
      console.info(`🧠 RFC ${dbName}: ${stats.historial.toLocaleString()} docs omitidos (${pct}%)`)
    }
  }

  // Flush final del buffer con reintentos
  if (buffer.length) {
    console.log(`📝 Guardando ${buffer.length} registros finales en history...`)
    let retries = 3
    while (retries > 0) {
      try {
        await historyCol.bulkWrite(buffer, { ordered: false })
        console.log(`✅ Registros finales guardados correctamente`)
        break
      } catch (error) {
        retries--
        if (retries === 0) {
          console.error(`❌ Error guardando registros finales después de 3 intentos:`, error.message)
          throw error
        }
        const backoffMs = (4 - retries) * 2000
        console.log(`⚠️  Error guardando registros finales, reintentando en ${backoffMs}ms... (${retries} intentos restantes)`)
        await new Promise(resolve => setTimeout(resolve, backoffMs))
      }
    }
  }

  // Destruir pool de workers
  await filePool.destroy()

  await client.close()
  console.log('🎉 MIGRACIÓN TERMINADA')
  process.exit(0)
}

main().catch(err => {
  console.error('💥 ERROR FATAL', err)
  process.exit(1)
})