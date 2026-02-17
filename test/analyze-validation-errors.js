/**
 * Script para analizar errores de validación en history
 * 
 * Uso:
 *   node test/analyze-validation-errors.js
 *   node test/analyze-validation-errors.js --sample 10  # Analizar 10 archivos de ejemplo
 */

import { MongoClient } from 'mongodb'
import dotenv from 'dotenv'
import fs from 'fs'
import path from 'path'

dotenv.config()

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017'
const SAMPLE_SIZE = parseInt(process.argv.find(arg => arg.startsWith('--sample'))?.split('=')[1] || '0', 10)

async function analyzeValidationErrors() {
  const client = new MongoClient(MONGO_URI)
  
  try {
    await client.connect()
    console.log('✅ Conectado a MongoDB')
    
    const historyCol = client
      .db('docs-history-migration-prod')
      .collection('api_upload_history')
    
    console.log('\n🔍 Buscando errores de validación (errorId: 2)...\n')
    
    // Buscar documentos con error de validación
    const validationErrors = await historyCol.find({
      'error.errorId': 2
    }).limit(100).toArray()
    
    if (validationErrors.length === 0) {
      console.log('✅ No se encontraron errores de validación')
      return
    }
    
    console.log(`⚠️  Encontrados ${validationErrors.length} errores de validación\n`)
    
    // Analizar patrones
    const patterns = {
      xmlEsPdf: 0,
      pdfEsXml: 0,
      xmlVacio: 0,
      pdfVacio: 0,
      otros: 0
    }
    
    const examples = []
    
    for (const error of validationErrors) {
      const mensaje = error.error.mensaje
      
      if (mensaje.includes("document_type='xml'") && mensaje.includes('%PDF')) {
        patterns.xmlEsPdf++
      } else if (mensaje.includes("document_type='pdf'") && mensaje.includes('<?xml')) {
        patterns.pdfEsXml++
      } else if (mensaje.includes("document_type='xml'")) {
        patterns.xmlVacio++
        if (examples.length < 5) {
          examples.push({
            uuid: error.uuid,
            dbOrigen: error.dbOrigen,
            mensaje: mensaje,
            preview: mensaje.match(/Preview: (.+)/)?.[1] || 'N/A'
          })
        }
      } else if (mensaje.includes("document_type='pdf'")) {
        patterns.pdfVacio++
      } else {
        patterns.otros++
      }
    }
    
    console.log(`📊 Patrones de errores:`)
    console.log(`   XML es realmente PDF: ${patterns.xmlEsPdf}`)
    console.log(`   PDF es realmente XML: ${patterns.pdfEsXml}`)
    console.log(`   XML no válido/vacío: ${patterns.xmlVacio}`)
    console.log(`   PDF no válido/vacío: ${patterns.pdfVacio}`)
    console.log(`   Otros: ${patterns.otros}`)
    
    if (examples.length > 0) {
      console.log(`\n📄 Ejemplos de XMLs no válidos:\n`)
      for (const ex of examples) {
        console.log(`UUID: ${ex.uuid}`)
        console.log(`DB: ${ex.dbOrigen}`)
        console.log(`Preview: ${ex.preview}`)
        console.log('')
      }
    }
    
    // Si se solicita, analizar archivos físicos
    if (SAMPLE_SIZE > 0) {
      console.log(`\n🔬 Analizando ${SAMPLE_SIZE} archivos físicos...\n`)
      
      const samplesToAnalyze = validationErrors.slice(0, SAMPLE_SIZE)
      
      for (const error of samplesToAnalyze) {
        // Buscar el documento original en la base de datos
        const col = client.db(error.dbOrigen).collection('data')
        const originalDoc = await col.findOne({ uuid: error.uuid })
        
        if (!originalDoc || !originalDoc.sources) {
          console.log(`⚠️  UUID ${error.uuid}: No se encontró documento original`)
          continue
        }
        
        console.log(`\n📄 UUID: ${error.uuid}`)
        console.log(`   DB: ${error.dbOrigen}`)
        
        // Analizar XML
        let xmlSource = originalDoc.sources.find(s => s.type === '001')
        if (!xmlSource) {
          xmlSource = originalDoc.sources.find(s => s.type === '000')
        }
        
        if (xmlSource) {
          const xmlPath = path.join(xmlSource.filePath, xmlSource.fileName)
          console.log(`   XML Path: ${xmlPath}`)
          
          if (fs.existsSync(xmlPath)) {
            const stats = fs.statSync(xmlPath)
            console.log(`   XML Size: ${stats.size} bytes`)
            
            const buffer = fs.readFileSync(xmlPath)
            const content = buffer.toString('utf8', 0, 200)
            console.log(`   XML Preview: ${content.substring(0, 100)}`)
            
            // Verificar encoding
            const isUTF8 = buffer.toString('utf8').length === buffer.length
            console.log(`   Is UTF-8: ${isUTF8}`)
            
            // Verificar si es realmente XML
            const isXML = 
              content.includes('<?xml') || 
              content.includes('<cfdi:') ||
              content.includes('<Comprobante') ||
              content.trim().startsWith('<')
            console.log(`   Is XML: ${isXML}`)
            
            // Verificar si es PDF
            const isPDF = content.includes('%PDF')
            console.log(`   Is PDF: ${isPDF}`)
          } else {
            console.log(`   ❌ Archivo no existe`)
          }
        }
        
        // Analizar PDF
        const pdfSource = originalDoc.sources.find(s => s.type === '002')
        if (pdfSource) {
          const pdfPath = path.join(pdfSource.filePath, pdfSource.fileName)
          console.log(`   PDF Path: ${pdfPath}`)
          
          if (fs.existsSync(pdfPath)) {
            const stats = fs.statSync(pdfPath)
            console.log(`   PDF Size: ${stats.size} bytes`)
            
            const buffer = fs.readFileSync(pdfPath)
            const content = buffer.toString('utf8', 0, 50)
            
            const isPDF = content.includes('%PDF')
            console.log(`   Is PDF: ${isPDF}`)
            
            const isXML = content.includes('<?xml') || content.includes('<cfdi:')
            console.log(`   Is XML: ${isXML}`)
          } else {
            console.log(`   ❌ Archivo no existe`)
          }
        }
      }
    } else {
      console.log(`\n💡 Para analizar archivos físicos, ejecuta:`)
      console.log(`   node test/analyze-validation-errors.js --sample=10`)
    }
    
  } catch (error) {
    console.error('❌ Error:', error.message)
    console.error(error.stack)
  } finally {
    await client.close()
  }
}

analyzeValidationErrors()
