/**
 * Script para probar el API con 1000 requests
 * Usa un RFC que NO esté en la lista de excluidos
 * Busca UN SOLO RFC que tenga al menos 1000 documentos disponibles
 * 
 * Uso:
 *   node test/api-test-1000.js
 */

import { MongoClient } from 'mongodb'
import dotenv from 'dotenv'
import pLimit from 'p-limit'
import { enviarAPI } from '../src/api.js'
import { leerArchivosParalelo } from '../src/helper.js'
import { filePool } from '../src/filePool.js'
import { registrarBulk } from '../src/db.js'

dotenv.config()

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017'
const EXCLUDED_RFCS = ['AAA850730TR7', 'AAG150619E65', 'AAI580414GA9', 'AME750808D48']
const MAX_REQUESTS = 1000
const CONCURRENCY = 30 // Requests concurrentes
const SAVE_TO_HISTORY = true // Guardar en history

const dateFrom = new Date('2025-01-01T00:00:00Z')
const dateTo = new Date('2025-12-31T23:59:59Z')

// Buffer para bulk writes
const buffer = []
const BULK_SIZE = 100

async function testAPI() {
  const client = new MongoClient(MONGO_URI)
  
  try {
    console.log('🔌 Conectando a MongoDB...')
    await client.connect()
    console.log('✅ Conectado a MongoDB')
    
    // Inicializar pool de workers
    await filePool.init()
    
    // Obtener colección de history
    const historyCol = client
      .db('docs-history-migration-prod')
      .collection('api_upload_history')
    
    // Obtener todas las bases de datos RFC
    console.log('📊 Obteniendo bases de datos RFC...')
    const allDBs = await client.db().admin().listDatabases()
    const rfcDBs = allDBs.databases
      .filter(db => db.name.match(/^[A-Z0-9]{12,13}$/))
      .filter(db => !EXCLUDED_RFCS.includes(db.name))
      .map(db => db.name)
    
    if (rfcDBs.length === 0) {
      console.log('❌ No se encontraron RFCs válidos (todos están excluidos)')
      return
    }
    
    console.log(`✅ Encontradas ${rfcDBs.length} bases de datos RFC válidas`)
    
    // Buscar UN SOLO RFC que tenga al menos 1000 documentos
    console.log(`\n🔍 Buscando UN RFC con al menos ${MAX_REQUESTS} documentos no procesados...`)
    
    let selectedRFC = null
    let allDocsToProcess = []
    
    for (const rfcCandidate of rfcDBs) {
      console.log(`\n🔍 Revisando RFC: ${rfcCandidate}`)
      const col = client.db(rfcCandidate).collection('data')
      
      // Cargar UUIDs ya enviados desde history para este RFC
      const enviadosSet = new Set()
      const cursor = historyCol.find(
        {
          dbOrigen: rfcCandidate,
          fechaTimbrado: { $gte: dateFrom, $lte: dateTo }
        },
        { projection: { uuid: 1 } }
      )
      
      for await (const d of cursor) {
        enviadosSet.add(d.uuid)
      }
      
      console.log(`   Ya procesados: ${enviadosSet.size}`)
      
      // Buscar documentos no procesados de este RFC
      let skip = 0
      const batchSize = 500
      const rfcDocs = []
      
      while (rfcDocs.length < MAX_REQUESTS) {
        const batch = await col.find({
          fechaTimbrado: { $gte: dateFrom, $lte: dateTo },
          sources: { $exists: true, $ne: [] }
        })
        .skip(skip)
        .limit(batchSize)
        .toArray()
        
        if (batch.length === 0) {
          break
        }
        
        // Filtrar los que no están en history
        const nuevos = batch.filter(doc => !enviadosSet.has(doc.uuid))
        rfcDocs.push(...nuevos)
        
        skip += batchSize
        
        if (rfcDocs.length >= MAX_REQUESTS) {
          break
        }
      }
      
      if (rfcDocs.length >= MAX_REQUESTS) {
        selectedRFC = rfcCandidate
        allDocsToProcess = rfcDocs.slice(0, MAX_REQUESTS).map(doc => ({ ...doc, dbOrigen: selectedRFC }))
        console.log(`   ✅ RFC seleccionado: ${selectedRFC} con ${allDocsToProcess.length} documentos`)
        break
      } else {
        console.log(`   ⚠️  Solo tiene ${rfcDocs.length} documentos disponibles (necesita ${MAX_REQUESTS})`)
      }
    }
    
    if (!selectedRFC || allDocsToProcess.length === 0) {
      console.log('\n⚠️  No se encontró ningún RFC con al menos 1000 documentos no procesados')
      return
    }
    
    console.log(`\n✅ RFC seleccionado: ${selectedRFC}`)
    console.log(`✅ Documentos a procesar: ${allDocsToProcess.length}`)
    
    console.log(`\n🚀 Iniciando prueba con ${allDocsToProcess.length} requests...`)
    console.log(`   Concurrencia: ${CONCURRENCY}`)
    console.log(``)
    
    const limit = pLimit(CONCURRENCY)
    const stats = {
      total: 0,
      exitosos: 0,
      fallidos: 0,
      sinArchivos: 0,
      validacionFallida: 0,
      startTime: Date.now()
    }
    
    const tareas = allDocsToProcess.map((doc, index) => 
      limit(async () => {
        try {
          // Leer archivos
          const { xmlBase64, pdfBase64 } = await leerArchivosParalelo(doc.sources)
          
          if (!xmlBase64 && !pdfBase64) {
            stats.sinArchivos++
            
            if (SAVE_TO_HISTORY) {
              await registrarBulk(historyCol, {
                uuid: doc.uuid,
                dbOrigen: selectedRFC,
                fechaEmision: doc.fechaEmision,
                fechaTimbrado: doc.fechaTimbrado,
                status: 'failed',
                error: {
                  errorId: 1,
                  mensaje: 'Sin archivos'
                }
              }, buffer, BULK_SIZE)
            }
            
            return
          }
          
          // Construir payload
          const payload = {
            entry_point: 'emision',
            documents: []
          }
          
          if (xmlBase64) {
            payload.documents.push({ document_type: 'xml', document_data: xmlBase64 })
          }
          
          if (pdfBase64) {
            payload.documents.push({ document_type: 'pdf', document_data: pdfBase64 })
          }
          
          // Validar contenido
          for (const docPayload of payload.documents) {
            const decoded = Buffer.from(docPayload.document_data, 'base64').toString('utf8', 0, 200)
            
            if (docPayload.document_type === 'xml') {
              const isXML = 
                decoded.includes('<?xml') || 
                decoded.includes('<cfdi:') ||
                decoded.includes('<Comprobante') ||
                decoded.trim().startsWith('<')
              
              if (!isXML) {
                stats.validacionFallida++
                
                if (SAVE_TO_HISTORY) {
                  await registrarBulk(historyCol, {
                    uuid: doc.uuid,
                    dbOrigen: selectedRFC,
                    fechaEmision: doc.fechaEmision,
                    fechaTimbrado: doc.fechaTimbrado,
                    xmlExiste: !!xmlBase64,
                    pdfExiste: !!pdfBase64,
                    status: 'failed',
                    error: {
                      errorId: 2,
                      mensaje: `Validación de payload fallida: document_type='xml' pero contenido NO es XML`
                    }
                  }, buffer, BULK_SIZE)
                }
                
                return
              }
            } else if (docPayload.document_type === 'pdf') {
              if (!decoded.includes('%PDF')) {
                stats.validacionFallida++
                
                if (SAVE_TO_HISTORY) {
                  await registrarBulk(historyCol, {
                    uuid: doc.uuid,
                    dbOrigen: selectedRFC,
                    fechaEmision: doc.fechaEmision,
                    fechaTimbrado: doc.fechaTimbrado,
                    xmlExiste: !!xmlBase64,
                    pdfExiste: !!pdfBase64,
                    status: 'failed',
                    error: {
                      errorId: 2,
                      mensaje: `Validación de payload fallida: document_type='pdf' pero contenido NO es PDF`
                    }
                  }, buffer, BULK_SIZE)
                }
                
                return
              }
            }
          }
          
          // Enviar al API
          const response = await enviarAPI('invoice', payload, doc.uuid)
          stats.exitosos++
          
          // Guardar en history
          if (SAVE_TO_HISTORY) {
            const jobId = response?.data?.job_id || null
            const jobStatus = response?.data?.status || null
            
            const payloadSummary = {
              entry_point: 'emision',
              documents: payload.documents.map(d => ({
                document_type: d.document_type,
                data_length: d.document_data.length,
                data_preview: d.document_data.substring(0, 50)
              }))
            }
            
            await registrarBulk(historyCol, {
              uuid: doc.uuid,
              dbOrigen: selectedRFC,
              fechaEmision: doc.fechaEmision,
              fechaTimbrado: doc.fechaTimbrado,
              xmlExiste: !!xmlBase64,
              pdfExiste: !!pdfBase64,
              status: 'sent',
              apiResponse: {
                jobId,
                jobStatus
              },
              payloadSent: payloadSummary
            }, buffer, BULK_SIZE)
          }
          
          // Log de progreso cada 100 requests
          if ((stats.exitosos + stats.fallidos) % 100 === 0) {
            const elapsed = ((Date.now() - stats.startTime) / 1000).toFixed(1)
            const rate = ((stats.exitosos + stats.fallidos) / elapsed * 60).toFixed(1)
            console.log(`📊 Progreso: ${stats.exitosos + stats.fallidos}/${MAX_REQUESTS} | Exitosos: ${stats.exitosos} | Fallidos: ${stats.fallidos} | Rate: ${rate} req/min`)
          }
          
        } catch (error) {
          stats.fallidos++
          
          if (SAVE_TO_HISTORY) {
            const errorMsg = error.response?.data?.detail?.[0]?.msg || error.message || 'Error desconocido'
            
            await registrarBulk(historyCol, {
              uuid: doc.uuid,
              dbOrigen: selectedRFC,
              fechaEmision: doc.fechaEmision,
              fechaTimbrado: doc.fechaTimbrado,
              status: 'failed',
              error: {
                errorId: 0,
                mensaje: errorMsg,
                statusCode: error.response?.status
              }
            }, buffer, BULK_SIZE)
          }
          
          if (stats.fallidos <= 5) {
            console.log(`❌ Error en documento ${index + 1}: ${error.message}`)
          }
        } finally {
          stats.total++
        }
      })
    )
    
    await Promise.all(tareas)
    
    // Flush final del buffer
    if (SAVE_TO_HISTORY && buffer.length > 0) {
      console.log(`\n📝 Guardando ${buffer.length} registros finales en history...`)
      await historyCol.bulkWrite(buffer, { ordered: false })
      console.log(`✅ Registros guardados en history`)
    }
    
    const elapsed = (Date.now() - stats.startTime) / 1000
    const rate = (stats.total / elapsed * 60).toFixed(1)
    
    console.log(`\n\n📊 ===== RESULTADOS =====`)
    console.log(`RFC usado: ${selectedRFC}`)
    console.log(`Total procesados: ${stats.total}`)
    console.log(`✅ Exitosos: ${stats.exitosos} (${(stats.exitosos/stats.total*100).toFixed(1)}%)`)
    console.log(`❌ Fallidos: ${stats.fallidos} (${(stats.fallidos/stats.total*100).toFixed(1)}%)`)
    console.log(`📁 Sin archivos: ${stats.sinArchivos}`)
    console.log(`⚠️  Validación fallida: ${stats.validacionFallida}`)
    console.log(`⏱️  Tiempo total: ${elapsed.toFixed(1)}s`)
    console.log(`🚀 Rate: ${rate} req/min`)
    console.log(`========================\n`)
    
  } catch (error) {
    console.error('❌ Error:', error.message)
    console.error(error.stack)
  } finally {
    await filePool.destroy()
    await client.close()
  }
}

testAPI()
