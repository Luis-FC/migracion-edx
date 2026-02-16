/**
 * Script para verificar que job_id y jobStatus se están guardando correctamente
 * 
 * Uso:
 *   node test/verify-job-fields.js
 */

import { MongoClient } from 'mongodb'
import dotenv from 'dotenv'

dotenv.config()

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017'

async function verificarCampos() {
  const client = new MongoClient(MONGO_URI)
  
  try {
    await client.connect()
    console.log('✅ Conectado a MongoDB')
    
    const historyCol = client
      .db('docs-history-migration-prod')
      .collection('api_upload_history')
    
    // Buscar documentos recientes con status 'sent'
    const docsRecientes = await historyCol
      .find({ status: 'sent' })
      .sort({ fecha: -1 })
      .limit(10)
      .toArray()
    
    console.log(`\n📊 Últimos 10 documentos enviados:\n`)
    
    if (docsRecientes.length === 0) {
      console.log('⚠️  No se encontraron documentos con status "sent"')
      return
    }
    
    let conJobId = 0
    let sinJobId = 0
    
    docsRecientes.forEach((doc, i) => {
      console.log(`${i + 1}. UUID: ${doc.uuid}`)
      console.log(`   DB Origen: ${doc.dbOrigen}`)
      console.log(`   Status: ${doc.status}`)
      console.log(`   Job ID: ${doc.apiResponse?.jobId || '❌ NO PRESENTE'}`)
      console.log(`   Job Status: ${doc.apiResponse?.jobStatus || '❌ NO PRESENTE'}`)
      
      // Verificar payload enviado
      if (doc.payloadSent) {
        console.log(`   Payload Enviado:`)
        console.log(`     Entry Point: ${doc.payloadSent.entry_point}`)
        console.log(`     Documentos: ${doc.payloadSent.documents?.length || 0}`)
        
        doc.payloadSent.documents?.forEach((d, idx) => {
          console.log(`       ${idx + 1}. Tipo: ${d.document_type} | Length: ${d.data_length} | Preview: ${d.data_preview?.substring(0, 30)}...`)
        })
      } else {
        console.log(`   Payload: ❌ NO PRESENTE`)
      }
      
      console.log(`   Fecha: ${doc.fecha}`)
      console.log('')
      
      if (doc.apiResponse?.jobId) conJobId++
      else sinJobId++
    })
    
    console.log(`\n📈 Resumen:`)
    console.log(`   ✅ Con job_id: ${conJobId}`)
    console.log(`   ❌ Sin job_id: ${sinJobId}`)
    
    if (conJobId > 0) {
      console.log(`\n✅ Los campos apiResponse.jobId y apiResponse.jobStatus se están guardando correctamente`)
    } else {
      console.log(`\n⚠️  Ningún documento tiene apiResponse.jobId. Posibles causas:`)
      console.log(`   1. El API no está devolviendo job_id en la respuesta`)
      console.log(`   2. La estructura de la respuesta es diferente a response.data.job_id`)
      console.log(`   3. Los documentos son anteriores a la implementación`)
    }
    
    // Mostrar un ejemplo de documento completo
    if (docsRecientes.length > 0) {
      console.log(`\n📄 Ejemplo de documento completo:`)
      console.log(JSON.stringify(docsRecientes[0], null, 2))
    }
    
  } catch (error) {
    console.error('❌ Error:', error.message)
  } finally {
    await client.close()
  }
}

verificarCampos()
