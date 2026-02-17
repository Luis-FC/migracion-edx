/**
 * Script para debuggear los errores de validación del RFC BAX871207MN3
 */

import { MongoClient } from 'mongodb'
import dotenv from 'dotenv'
import fs from 'fs'
import path from 'path'

dotenv.config()

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017'

async function debugBAX() {
  const client = new MongoClient(MONGO_URI)
  
  try {
    await client.connect()
    console.log('✅ Conectado a MongoDB')
    
    const historyCol = client
      .db('docs-history-migration-prod')
      .collection('api_upload_history')
    
    // Buscar errores de validación del RFC BAX871207MN3
    console.log('\n🔍 Buscando errores de validación en BAX871207MN3...\n')
    
    const errors = await historyCol.find({
      dbOrigen: 'BAX871207MN3',
      'error.errorId': 2
    }).limit(10).toArray()
    
    console.log(`⚠️  Encontrados ${errors.length} errores de validación\n`)
    
    for (const error of errors.slice(0, 3)) {
      console.log(`\n📄 UUID: ${error.uuid}`)
      console.log(`   Error: ${error.error.mensaje}`)
      
      // Buscar documento original
      const col = client.db('BAX871207MN3').collection('data')
      const doc = await col.findOne({ uuid: error.uuid })
      
      if (!doc || !doc.sources) {
        console.log(`   ❌ No se encontró documento original`)
        continue
      }
      
      console.log(`\n   Sources:`)
      for (const source of doc.sources) {
        const filePath = path.join(source.filePath, source.fileName)
        console.log(`   - Tipo ${source.type}: ${filePath}`)
        
        if (fs.existsSync(filePath)) {
          const stats = fs.statSync(filePath)
          const buffer = fs.readFileSync(filePath)
          const preview = buffer.toString('utf8', 0, 100)
          
          console.log(`     Size: ${stats.size} bytes`)
          console.log(`     Preview: ${preview.substring(0, 80)}...`)
          
          const isXML = preview.includes('<?xml') || preview.includes('<cfdi:') || preview.includes('<Comprobante')
          const isPDF = preview.includes('%PDF')
          
          console.log(`     Es XML: ${isXML}`)
          console.log(`     Es PDF: ${isPDF}`)
        } else {
          console.log(`     ❌ Archivo no existe`)
        }
      }
    }
    
  } catch (error) {
    console.error('❌ Error:', error.message)
    console.error(error.stack)
  } finally {
    await client.close()
  }
}

debugBAX()
