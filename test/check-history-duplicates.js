/**
 * Script para verificar duplicados en history y analizar qué se está omitiendo
 */

import { MongoClient } from 'mongodb'
import dotenv from 'dotenv'

dotenv.config()

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017'

async function checkHistory() {
  const client = new MongoClient(MONGO_URI)
  
  try {
    await client.connect()
    console.log('✅ Conectado a MongoDB')
    
    const historyCol = client
      .db('docs-history-migration-prod')
      .collection('api_upload_history')
    
    console.log('\n📊 Analizando history...\n')
    
    // Contar por status
    const byStatus = await historyCol.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1 } }
    ]).toArray()
    
    console.log('📈 Documentos por status:')
    for (const item of byStatus) {
      console.log(`   ${item._id || 'null'}: ${item.count.toLocaleString()}`)
    }
    
    // Contar por errorId
    const byErrorId = await historyCol.aggregate([
      {
        $match: { 'error.errorId': { $exists: true } }
      },
      {
        $group: {
          _id: '$error.errorId',
          count: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ]).toArray()
    
    console.log('\n📈 Documentos por errorId:')
    for (const item of byErrorId) {
      console.log(`   errorId ${item._id}: ${item.count.toLocaleString()}`)
    }
    
    // Buscar duplicados (mismo uuid + dbOrigen)
    console.log('\n🔍 Buscando duplicados (mismo uuid + dbOrigen)...')
    
    const duplicates = await historyCol.aggregate([
      {
        $group: {
          _id: { uuid: '$uuid', dbOrigen: '$dbOrigen' },
          count: { $sum: 1 },
          docs: { $push: { status: '$status', errorId: '$error.errorId', fecha: '$fecha' } }
        }
      },
      {
        $match: { count: { $gt: 1 } }
      },
      { $limit: 10 }
    ]).toArray()
    
    if (duplicates.length > 0) {
      console.log(`⚠️  Encontrados duplicados:\n`)
      for (const dup of duplicates) {
        console.log(`UUID: ${dup._id.uuid} | DB: ${dup._id.dbOrigen} | Veces: ${dup.count}`)
        for (const doc of dup.docs) {
          console.log(`   - status: ${doc.status} | errorId: ${doc.errorId} | fecha: ${doc.fecha}`)
        }
        console.log('')
      }
    } else {
      console.log('✅ No se encontraron duplicados')
    }
    
    // Verificar qué se está omitiendo actualmente
    console.log('\n📋 Documentos que se OMITEN actualmente (según cargarUuidsEnviados):')
    
    const dateFrom = new Date('2025-01-01T00:00:00Z')
    const dateTo = new Date('2025-12-31T23:59:59Z')
    
    const omitidos = await historyCol.aggregate([
      {
        $match: {
          fechaTimbrado: { $gte: dateFrom, $lte: dateTo },
          $or: [{ status: 'sent' }, { 'error.errorId': 1 }]
        }
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 }
        }
      }
    ]).toArray()
    
    let totalOmitidos = 0
    for (const item of omitidos) {
      console.log(`   ${item._id}: ${item.count.toLocaleString()}`)
      totalOmitidos += item.count
    }
    console.log(`   TOTAL OMITIDOS: ${totalOmitidos.toLocaleString()}`)
    
    // Verificar qué NO se está omitiendo
    console.log('\n📋 Documentos que NO se omiten (se reintentarán):')
    
    const noOmitidos = await historyCol.aggregate([
      {
        $match: {
          fechaTimbrado: { $gte: dateFrom, $lte: dateTo },
          status: { $ne: 'sent' },
          'error.errorId': { $ne: 1 }
        }
      },
      {
        $group: {
          _id: { status: '$status', errorId: '$error.errorId' },
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1 } }
    ]).toArray()
    
    let totalNoOmitidos = 0
    for (const item of noOmitidos) {
      console.log(`   status: ${item._id.status} | errorId: ${item._id.errorId}: ${item.count.toLocaleString()}`)
      totalNoOmitidos += item.count
    }
    console.log(`   TOTAL NO OMITIDOS: ${totalNoOmitidos.toLocaleString()}`)
    
    console.log('\n💡 Recomendación:')
    if (totalNoOmitidos > 0) {
      console.log('   Hay documentos con errores que se reintentarán en cada ejecución.')
      console.log('   Considera omitir también errorId: 0 y errorId: 2 si no quieres reintentarlos.')
    } else {
      console.log('   ✅ Todos los documentos procesados se están omitiendo correctamente.')
    }
    
  } catch (error) {
    console.error('❌ Error:', error.message)
    console.error(error.stack)
  } finally {
    await client.close()
  }
}

checkHistory()
