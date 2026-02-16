/**
 * Script para verificar que los sources en MongoDB tengan los tipos correctos
 * y que los archivos en disco sean del tipo correcto
 * 
 * Uso:
 *   node test/verify-sources.js [RFC_DB_NAME]
 */

import { MongoClient } from 'mongodb'
import dotenv from 'dotenv'
import fs from 'fs'
import path from 'path'

dotenv.config()

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017'
const RFC_DB = process.argv[2] // Opcional: especificar una base de datos

async function verificarSources() {
  const client = new MongoClient(MONGO_URI)
  
  try {
    await client.connect()
    console.log('✅ Conectado a MongoDB')
    
    let rfcDBs = []
    
    if (RFC_DB) {
      rfcDBs = [{ name: RFC_DB }]
      console.log(`\n📊 Verificando base de datos: ${RFC_DB}`)
    } else {
      const allDBs = await client.db().admin().listDatabases()
      rfcDBs = allDBs.databases.filter(db => db.name.match(/^[A-Z0-9]{12,13}$/))
      console.log(`\n📊 Verificando ${rfcDBs.length} bases de datos RFC`)
    }
    
    let totalDocs = 0
    let docsConProblemas = 0
    let problemasDetallados = {
      xmlEsPdf: 0,
      pdfEsXml: 0,
      xmlNoExiste: 0,
      pdfNoExiste: 0,
      xmlCorrupto: 0,
      pdfCorrupto: 0,
      tipoIncorrecto: 0
    }
    
    for (const rfcDB of rfcDBs.slice(0, 5)) { // Solo primeras 5 bases para no tardar mucho
      const col = client.db(rfcDB.name).collection('invoices')
      
      // Tomar muestra de 50 documentos
      const docs = await col.find({ 
        sources: { $exists: true, $ne: [] }
      }).limit(50).toArray()
      
      console.log(`\n🔍 Verificando ${docs.length} documentos de ${rfcDB.name}...`)
      
      for (const doc of docs) {
        totalDocs++
        let tieneProblema = false
        
        // Intentar obtener XML: primero '001', si no existe intentar '000'
        let xmlSource = doc.sources.find(s => s.type === '001')
        if (!xmlSource) {
          xmlSource = doc.sources.find(s => s.type === '000')
        }
        const pdfSource = doc.sources.find(s => s.type === '002')
        
        // Verificar XML
        if (xmlSource) {
          const xmlPath = path.join(xmlSource.filePath, xmlSource.fileName)
          
          if (!fs.existsSync(xmlPath)) {
            problemasDetallados.xmlNoExiste++
            tieneProblema = true
          } else {
            try {
              const buffer = fs.readFileSync(xmlPath)
              const content = buffer.toString('utf8', 0, 100)
              
              // Verificar que sea XML
              if (content.includes('%PDF')) {
                console.log(`   ❌ UUID ${doc.uuid}: XML es realmente PDF`)
                console.log(`      Ruta: ${xmlPath}`)
                problemasDetallados.xmlEsPdf++
                tieneProblema = true
              } else if (!content.includes('<?xml') && !content.includes('<cfdi:')) {
                console.log(`   ⚠️  UUID ${doc.uuid}: XML no tiene marcadores XML válidos`)
                console.log(`      Preview: ${content.substring(0, 50)}`)
                problemasDetallados.xmlCorrupto++
                tieneProblema = true
              }
            } catch (err) {
              problemasDetallados.xmlCorrupto++
              tieneProblema = true
            }
          }
        }
        
        // Verificar PDF
        if (pdfSource) {
          const pdfPath = path.join(pdfSource.filePath, pdfSource.fileName)
          
          if (!fs.existsSync(pdfPath)) {
            problemasDetallados.pdfNoExiste++
            tieneProblema = true
          } else {
            try {
              const buffer = fs.readFileSync(pdfPath)
              const content = buffer.toString('utf8', 0, 100)
              
              // Verificar que sea PDF
              if (content.includes('<?xml') || content.includes('<cfdi:')) {
                console.log(`   ❌ UUID ${doc.uuid}: PDF es realmente XML`)
                console.log(`      Ruta: ${pdfPath}`)
                problemasDetallados.pdfEsXml++
                tieneProblema = true
              } else if (!content.includes('%PDF')) {
                console.log(`   ⚠️  UUID ${doc.uuid}: PDF no tiene marcador %PDF`)
                console.log(`      Preview: ${content.substring(0, 50)}`)
                problemasDetallados.pdfCorrupto++
                tieneProblema = true
              }
            } catch (err) {
              problemasDetallados.pdfCorrupto++
              tieneProblema = true
            }
          }
        }
        
        // Verificar tipos en sources
        for (const source of doc.sources) {
          if (source.type !== '000' && source.type !== '001' && source.type !== '002') {
            console.log(`   ⚠️  UUID ${doc.uuid}: Tipo desconocido '${source.type}'`)
            problemasDetallados.tipoIncorrecto++
            tieneProblema = true
          }
        }
        
        if (tieneProblema) {
          docsConProblemas++
        }
      }
    }
    
    console.log(`\n\n📊 ===== RESUMEN =====`)
    console.log(`Total documentos verificados: ${totalDocs}`)
    console.log(`Documentos con problemas: ${docsConProblemas} (${(docsConProblemas/totalDocs*100).toFixed(1)}%)`)
    console.log(`\nDesglose de problemas:`)
    console.log(`  XML es realmente PDF: ${problemasDetallados.xmlEsPdf}`)
    console.log(`  PDF es realmente XML: ${problemasDetallados.pdfEsXml}`)
    console.log(`  XML no existe: ${problemasDetallados.xmlNoExiste}`)
    console.log(`  PDF no existe: ${problemasDetallados.pdfNoExiste}`)
    console.log(`  XML corrupto/inválido: ${problemasDetallados.xmlCorrupto}`)
    console.log(`  PDF corrupto/inválido: ${problemasDetallados.pdfCorrupto}`)
    console.log(`  Tipo incorrecto en sources: ${problemasDetallados.tipoIncorrecto}`)
    
    if (docsConProblemas === 0) {
      console.log(`\n✅ No se encontraron problemas en la muestra verificada`)
    } else {
      console.log(`\n⚠️  Se encontraron problemas. Posibles causas:`)
      console.log(`   1. Los sources en MongoDB tienen tipos incorrectos`)
      console.log(`   2. Los archivos en disco están en la ubicación incorrecta`)
      console.log(`   3. Los archivos están corruptos`)
    }
    
  } catch (error) {
    console.error('❌ Error:', error.message)
  } finally {
    await client.close()
  }
}

verificarSources()
