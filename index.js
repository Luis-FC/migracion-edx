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
   Lectura archivos: ${(fileAvg * 2).toFixed(0)}ms (${filePct}% del tiempo total)
   Llamada al API: ${apiAvg.toFixed(0)}ms (${apiPct}% del tiempo total)
   Total: ${totalTimePerDoc.toFixed(0)}ms
   
💡 Nota: Lectura y API son secuenciales, por eso los throughput
   observados son similares (ambos dividen entre el mismo tiempo total)`)
    
    console.info(`
📈 Throughput Observado (Tiempo de Reloj):
   Lectura: ${fileDocsPerMin.toFixed(0)} docs/min (medido en ${elapsedMin.toFixed(1)} min)
   API: ${apiDocsPerMin.toFixed(0)} docs/min (medido en ${elapsedMin.toFixed(1)} min)
   Diferencia: ${fileCapacitySurplus > 0 ? '+' : ''}${fileCapacitySurplus.toFixed(0)} docs/min (${fileSurplusPct > 0 ? '+' : ''}${fileSurplusPct}%)
   
⚡ Capacidad Teórica (Si trabajaran solos con CONC=${config.concurrency}):
   Lectura podría procesar: ${fileTheoreticalCapacity.toFixed(0)} docs/min
   API podría procesar: ${apiTheoreticalCapacity.toFixed(0)} docs/min
   Ratio: Lectura es ${(fileTheoreticalCapacity / apiTheoreticalCapacity).toFixed(1)}x más rápida`)
    
    if (fileDocsPerMin < apiDocsPerMin * 0.8) {
      console.warn(`
🔴 CUELLO DE BOTELLA: LECTURA DE ARCHIVOS
   La lectura NO puede mantener el ritmo del API
   
   💡 Recomendaciones:
   1. Aumenta FILE_WORKER_POOL_SIZE a ${config.fileWorkerPoolSize * 2}
   2. Verifica que uses SSD (no HDD)
   3. Aumenta FILE_CACHE_SIZE a ${config.fileCacheSize * 2}`)
    } else if (fileDocsPerMin > apiDocsPerMin * 1.2) {
      const apiSlowerBy = ((fileDocsPerMin / apiDocsPerMin - 1) * 100).toFixed(0)
      console.info(`
✅ CUELLO DE BOTELLA: API (NO LA LECTURA)
   La lectura es ${apiSlowerBy}% MÁS RÁPIDA que el API
   Lectura usa solo ${filePct}% del tiempo, API usa ${apiPct}%
   
   💡 Recomendaciones:
   1. Aumenta CONCURRENCY a ${Math.ceil(config.concurrency * 1.3)} para compensar API lento
   2. Contacta al equipo del API para optimizar (latencia actual: ${apiAvg.toFixed(0)}ms)
   3. La lectura está optimizada, NO requiere cambios`)
    } else {
      console.info(`
✅ SISTEMA BALANCEADO
   Lectura y API tienen capacidad similar
   Ambos componentes están optimizados`)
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

  // Resumen ejecutivo para demostrar cuello de botella
  if (apiStats.count > 100 && fileReadStats.count > 100) {
    const fileDocsPerMin = filesPerMin / 2
    const totalTimePerDoc = fileAvg * 2 + apiAvg
    const filePct = ((fileAvg * 2) / totalTimePerDoc * 100).toFixed(1)
    const apiPct = (apiAvg / totalTimePerDoc * 100).toFixed(1)
    const fileCapacitySurplus = fileDocsPerMin - docsPerMin
    const fileTheoreticalCapacity = config.concurrency / ((fileAvg * 2) / 1000) * 60
    const apiTheoreticalCapacity = config.concurrency / (apiAvg / 1000) * 60
    
    console.info(`
╔════════════════════════════════════════════════════════════════╗
║           📊 RESUMEN EJECUTIVO - ANÁLISIS DE RENDIMIENTO       ║
╚════════════════════════════════════════════════════════════════╝

🎯 CUELLO DE BOTELLA IDENTIFICADO:
   ${apiAvg > fileAvg * 10 ? '🔴 API (NO LA LECTURA)' : '✅ Sistema Balanceado'}

📈 EVIDENCIA (Porcentaje de Tiempo):
   • Lectura usa ${filePct}% del tiempo por documento
   • API usa ${apiPct}% del tiempo por documento
   • Lectura es ${(apiAvg / (fileAvg * 2)).toFixed(1)}x más rápida que el API

⚡ CAPACIDAD TEÓRICA (Con CONCURRENCY=${config.concurrency}):
   • Lectura podría procesar: ${fileTheoreticalCapacity.toFixed(0)} docs/min
   • API podría procesar: ${apiTheoreticalCapacity.toFixed(0)} docs/min
   • Ratio: Lectura ${(fileTheoreticalCapacity / apiTheoreticalCapacity).toFixed(1)}x más rápida

📊 THROUGHPUT OBSERVADO (Tiempo Real):
   • Lectura: ${fileDocsPerMin.toFixed(0)} docs/min
   • API: ${docsPerMin.toFixed(0)} docs/min
   • Nota: Son similares porque son secuenciales (Leer → API)

✅ CONCLUSIÓN:
   ${fileCapacitySurplus > 50 
     ? `La lectura usa solo ${filePct}% del tiempo total.
   Si trabajara sola, podría procesar ${fileTheoreticalCapacity.toFixed(0)} docs/min.
   NO es el cuello de botella. El API (${apiPct}% del tiempo) es el limitante.`
     : 'Sistema balanceado, ambos componentes optimizados.'}

════════════════════════════════════════════════════════════════
`)
  }

}, config.logInterval)


/* ===== MAIN ===== */
const rfcDBs = [
  "ECO8703238B9", "VIT970211ES7", "MED011012TD4", "CIM520117TG0", "EOT631205877", "AIN7902166C7",
  "VAR201016HL6", "AME6402291W3", "AIP900419FI1", "CLM9407017W4", "OCA150224QK0", "EUR170922SC0",
  "GPM9510126V6", "VPM5507058M9", "EPM811006HH2", "SMC9002172M8", "BAX871207MN3", "PEG170907426",
  "SES9008294DA", "KLA080704AKA", "IAL421117H86", "CIN150902UZ2", "NME900531HM0", "MOP1203275Y6",
  "CAM061021VD9", "OBR010723IT7", "EMG8107176LA", "CUA971210528", "ETR070911MS5", "SCM0012123D6",
  "IME920422SA6", "GID980420814", "EMS810717R34", "JCA160118586", "SCM940225J71", "PCD730301VB5",
  "VEN201019HU2", "PCM890601UH9", "IRA710720365", "CMA581216GV7", "RIN9508306P8", "FFV1712114C1",
  "SRE090617LY0", "EMQ180709H52", "HBA120524QMA", "SSE960828J41", "VVA201016H67", "GME0509285X2",
  "GAQ7606172A6", "HQU100513C37", "APL1202014C3", "SIA021205898", "CME9507123M7", "HPN970801A42",
  "SHM060208GS2", "SIP180820974", "CCA130625GE2", "HIR1801156D9", "OMB1803283A3", "JBU171219MJ6",
  "EML1310312I8", "MSM981208FQ5", "IIA951221LQA", "ARH070525P38", "TGP080515DP9", "ATM130404IM9",
  "BME0205275KA", "SVP2010167P5", "PSE001026IZ6", "CME140901UI8", "EBO210618HL9", "SGA080226I82",
  "OHC041202F74", "EPM9903027I6", "FME690614M49", "CPA150831D6A", "SNR751223Q91", "EMP1310318A0",
  "IME1505074CA", "FAM810519GZ3", "PIP971126P48", "BLM931201480", "IIM9412153N4", "AIH2207265R5",
  "PMM1907275A1", "AHM0706082G7", "VCO200921II7", "IIV870529H8A", "INV9901016E6", "RPX200812C8A",
  "BMA090701AD4", "OHS010606TZ8", "AME981023BY5", "PSO880407SN0", "CIT060821TU1", "HIM661103F1A",
  "OSU010110QS5", "HIM9409125M0", "GET110812D77", "EAD021205J94", "STC9407299V2", "CRE130227CQ8",
  "NWM070313D63", "NWM150225DV6", "PRI840509I96", "VIT800328HB5", "OHR181123CG6", "TST210622TW9",
  "VVM200921JN2", "PAD021205CS6", "CAL171010US4", "EAA210618ML1", "INF960111P76", "PES911018R76",
  "AER9311171Q0", "GAR071025751", "NWM170914EK0", "SSE210623HD3", "RAD021205SC9", "GAN791019G50",
  "ADA080313E56", "NWM130723DE3", "LOG210630PD4", "NWM130410D94", "PMZ100913SU4", "GGM120829752",
  "VPL100902Q56", "GAC650608AM5", "MEN130409NZ1", "GSE050704460", "DMI820312M42", "TNR040705LK2",
  "ALB180405AZ5", "MRE0511211H1", "STA010809NI7", "VAU2110138X3", "GAM230329V64", "VTO870123NU6",
  "GAC030306PE3", "RAC9509049G1", "MSU110615736", "SPG020614JW3", "SCO0102268GA", "ARE010406T55",
  "ACC170207FF1", "EVA021011TD5", "LHH241129EQ3", "AME2406058U2", "GRC920714CG2", "BME011010JA8",
  "CSE140703QV7", "CPQ981211R54", "IGE970318M56", "NWM140408DL0", "GON800318I3A", "ILU130626RH4",
  "CCM161220TB2", "CRP6901076S1", "RCR691215RD9", "RXH950824LS6", "RXH141210A90", "RAL9204231B4",
  "RFM700612QP5", "RXH1412106U1", "RXC1412102W4", "RXP141210TQ1", "RXL1412104T2", "RXH1412107H4",
  "ROO6806289C6", "RXS141210K27", "RXE1412103C1", "RXH1412103I3", "RXH1412108J8", "RXH141210CM1",
  "RXE1412105VA", "RXS141210RV0", "RXH870810254", "RXH141210GG1", "RXE1412106EA", "RXI1412108V5",
  "RXQ141210RC5", "RPO62060722A", "RXE141210Q91", "CRT840407RJ7", "XFM810330QM6", "DPM000525554",
  "RVA940520PG8", "BRO831227U7A", "ORO830923NA6", "BCO011019285", "RPA581029F33", "GRP0007266W7",
  "SCE900724PR2", "RXA1412106Z6", "RXV141210KN1", "VTS1307126Y0"
]
const dateFrom = new Date('2025-09-01T00:00:00Z')
const dateTo = new Date('2026-01-31T23:59:59Z')

async function main() {

  // Inicializar pool de workers para lectura de archivos
  await filePool.init()

  const client = new MongoClient(config.mongoUri, {
    maxPoolSize: 50,
    minPoolSize: 10,
    maxIdleTimeMS: 30000
  })
  
  console.log('🔌 Conectando a MongoDB...')
  await client.connect()
  console.log('✅ Conectado a MongoDB')

  const historyCol = client
    .db('docs-history-migration-prod')
    .collection('api_upload_history')

  const omittedStats = {}

  for (const dbName of rfcDBs) {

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

  if (buffer.length)
    await historyCol.bulkWrite(buffer, { ordered: false })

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