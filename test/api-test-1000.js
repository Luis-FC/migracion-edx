/**
 * Script para probar el API con 1000 requests
 * Usa un RFC que NO esté en la lista de excluidos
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

dotenv.config()

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017'
const EXCLUDED_RFCS = ['AAA850730TR7', 'AAG150619E65', 'AAI580414GA9', 'AME750808D48']
const MAX_REQUESTS = 1000
const CONCURRENCY = 30 // Requests concurrentes

const dateFrom = new Date('2025-01-01T00:00:00Z')
const dateTo = new Date('2025-12-31T23:59:59Z')

async function testAPI() {
  const client = new MongoClient(MONGO_URI)
  
  try {
    console.log('🔌 Conectando a MongoDB...')
    await client.connect()
    console.log('✅ Conectado a MongoDB')
    
    // Inicializar pool de workers
    await filePool.init()
    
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
    console.log(`📝 Usando RFC: ${rfcDBs[0]}`)
    
    // Usar el primer RFC disponible
    const selectedRFC = rfcDBs[0]
    const col = client.db(selectedRFC).collection('data')
    
    // Buscar documentos con archivos
    console.log(`\n🔍 Buscando documentos con archivos en ${selectedRFC}...`)
    const docs = await col.find({
      fechaTimbrado: { $gte: dateFrom, $lte: dateTo },
      sources: { $exists: true, $ne: [] }
    }).limit(MAX_REQUESTS).toArray()
    
    if (docs.length === 0) {
      console.log('❌ No se encontraron documentos con archivos')
      return
    }
    
    console.log(`✅ Encontrados ${docs.length} documentos`)
    console.log(`\n🚀 Iniciando prueba con ${Math.min(docs.length, MAX_REQUESTS)} requests...`)
    console.log(`   Concurrencia: ${CONCURRENCY}`)
    console.log(`   RFC: ${selectedRFC}`)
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
    
    const tareas = docs.slice(0, MAX_REQUESTS).map((doc, index) => 
      limit(async () => {
        try {
          // Leer archivos
          const { xmlBase64, pdfBase64 } = await leerArchivosParalelo(doc.sources)
          
          if (!xmlBase64 && !pdfBase64) {
            stats.sinArchivos++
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
                return
              }
            } else if (docPayload.document_type === 'pdf') {
              if (!decoded.includes('%PDF')) {
                stats.validacionFallida++
                return
              }
            }
          }
          
          // Enviar al API
          await enviarAPI('invoice', payload, doc.uuid)
          stats.exitosos++
          
          // Log de progreso cada 100 requests
          if ((stats.exitosos + stats.fallidos) % 100 === 0) {
            const elapsed = ((Date.now() - stats.startTime) / 1000).toFixed(1)
            const rate = ((stats.exitosos + stats.fallidos) / elapsed * 60).toFixed(1)
            console.log(`📊 Progreso: ${stats.exitosos + stats.fallidos}/${MAX_REQUESTS} | Exitosos: ${stats.exitosos} | Fallidos: ${stats.fallidos} | Rate: ${rate} req/min`)
          }
          
        } catch (error) {
          stats.fallidos++
          if (stats.fallidos <= 5) {
            console.log(`❌ Error en documento ${index + 1}: ${error.message}`)
          }
        } finally {
          stats.total++
        }
      })
    )
    
    await Promise.all(tareas)
    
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
