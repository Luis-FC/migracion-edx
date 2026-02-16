/**
 * Script para verificar que XML y PDF no se estén mezclando en el payload
 * 
 * Uso:
 *   node test/verify-payload.js
 */

import { MongoClient } from 'mongodb'
import dotenv from 'dotenv'
import fs from 'fs'
import path from 'path'

dotenv.config()

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017'

async function verificarPayload() {
  const client = new MongoClient(MONGO_URI)
  
  try {
    await client.connect()
    console.log('✅ Conectado a MongoDB')
    
    // Obtener un documento de ejemplo de la primera base
    const rfcDBs = await client.db().admin().listDatabases()
    const firstRFC = rfcDBs.databases.find(db => db.name.match(/^[A-Z0-9]{12,13}$/))
    
    if (!firstRFC) {
      console.log('⚠️  No se encontraron bases de datos de RFC')
      return
    }
    
    console.log(`\n📊 Usando base de datos: ${firstRFC.name}`)
    
    const col = client.db(firstRFC.name).collection('invoices')
    const doc = await col.findOne({ 
      sources: { $exists: true, $ne: [] }
    })
    
    if (!doc) {
      console.log('⚠️  No se encontró documento con sources')
      return
    }
    
    console.log(`\n📄 Documento UUID: ${doc.uuid}`)
    console.log(`   Sources:`, JSON.stringify(doc.sources, null, 2))
    
    // Verificar los tipos
    const xmlSource = doc.sources.find(s => s.type === '001')
    const pdfSource = doc.sources.find(s => s.type === '002')
    
    console.log(`\n🔍 Verificación de tipos:`)
    console.log(`   XML (tipo '001'): ${xmlSource ? '✅ Encontrado' : '❌ No encontrado'}`)
    console.log(`   PDF (tipo '002'): ${pdfSource ? '✅ Encontrado' : '❌ No encontrado'}`)
    
    if (xmlSource) {
      const xmlPath = path.join(xmlSource.filePath, xmlSource.fileName)
      console.log(`\n📁 Ruta XML: ${xmlPath}`)
      
      if (fs.existsSync(xmlPath)) {
        const xmlContent = fs.readFileSync(xmlPath, 'utf8')
        const first100 = xmlContent.substring(0, 100)
        console.log(`   Primeros 100 caracteres: ${first100}`)
        
        // Verificar que sea XML
        if (first100.includes('<?xml') || first100.includes('<cfdi:')) {
          console.log(`   ✅ Es un archivo XML válido`)
        } else {
          console.log(`   ⚠️  NO parece ser un archivo XML`)
        }
      } else {
        console.log(`   ❌ Archivo no existe`)
      }
    }
    
    if (pdfSource) {
      const pdfPath = path.join(pdfSource.filePath, pdfSource.fileName)
      console.log(`\n📁 Ruta PDF: ${pdfPath}`)
      
      if (fs.existsSync(pdfPath)) {
        const pdfBuffer = fs.readFileSync(pdfPath)
        const first10 = pdfBuffer.toString('utf8', 0, 10)
        console.log(`   Primeros 10 caracteres: ${first10}`)
        
        // Verificar que sea PDF
        if (first10.includes('%PDF')) {
          console.log(`   ✅ Es un archivo PDF válido`)
        } else {
          console.log(`   ⚠️  NO parece ser un archivo PDF`)
        }
      } else {
        console.log(`   ❌ Archivo no existe`)
      }
    }
    
    // Simular la lectura como lo hace el código
    console.log(`\n🔬 Simulando lectura del código:`)
    
    if (xmlSource) {
      const xmlPath = path.join(xmlSource.filePath, xmlSource.fileName)
      if (fs.existsSync(xmlPath)) {
        const buffer = fs.readFileSync(xmlPath)
        const base64 = buffer.toString('base64')
        console.log(`   XML Base64 length: ${base64.length}`)
        console.log(`   XML Base64 primeros 50 chars: ${base64.substring(0, 50)}`)
        
        // Decodificar para verificar
        const decoded = Buffer.from(base64, 'base64').toString('utf8')
        if (decoded.includes('<?xml') || decoded.includes('<cfdi:')) {
          console.log(`   ✅ XML decodificado correctamente`)
        } else {
          console.log(`   ⚠️  XML decodificado NO parece XML`)
        }
      }
    }
    
    if (pdfSource) {
      const pdfPath = path.join(pdfSource.filePath, pdfSource.fileName)
      if (fs.existsSync(pdfPath)) {
        const buffer = fs.readFileSync(pdfPath)
        const base64 = buffer.toString('base64')
        console.log(`   PDF Base64 length: ${base64.length}`)
        console.log(`   PDF Base64 primeros 50 chars: ${base64.substring(0, 50)}`)
        
        // Decodificar para verificar
        const decoded = Buffer.from(base64, 'base64').toString('utf8', 0, 10)
        if (decoded.includes('%PDF')) {
          console.log(`   ✅ PDF decodificado correctamente`)
        } else {
          console.log(`   ⚠️  PDF decodificado NO parece PDF`)
        }
      }
    }
    
    // Verificar que los tipos no se confundan
    console.log(`\n✅ CONCLUSIÓN:`)
    if (xmlSource && pdfSource) {
      const xmlPath = path.join(xmlSource.filePath, xmlSource.fileName)
      const pdfPath = path.join(pdfSource.filePath, pdfSource.fileName)
      
      if (xmlPath === pdfPath) {
        console.log(`   ❌ ERROR: XML y PDF apuntan al mismo archivo!`)
      } else {
        console.log(`   ✅ XML y PDF son archivos diferentes`)
      }
    }
    
  } catch (error) {
    console.error('❌ Error:', error.message)
  } finally {
    await client.close()
  }
}

verificarPayload()
