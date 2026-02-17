/**
 * Script para encontrar UUIDs duplicados en la colección history
 * 
 * Uso:
 *   node test/find-duplicates.js
 *   node test/find-duplicates.js --delete  # Para eliminar duplicados (deja el más reciente)
 */

import { MongoClient } from 'mongodb'
import dotenv from 'dotenv'

dotenv.config()

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017'
const DELETE_DUPLICATES = process.argv.includes('--delete')

async function findDuplicates() {
  const client = new MongoClient(MONGO_URI)
  
  try {
    await client.connect()
    console.log('✅ Conectado a MongoDB')
    
    const historyCol = client
      .db('docs-history-migration-prod')
      .collection('api_upload_history')
    
    console.log('\n🔍 Buscando UUIDs duplicados...\n')
    
    // Agregación para encontrar duplicados
    const duplicates = await historyCol.aggregate([
      {
        $group: {
          _id: { uuid: '$uuid', dbOrigen: '$dbOrigen' },
          count: { $sum: 1 },
          ids: { $push: '$_id' },
          fechas: { $push: '$fecha' },
          statuses: { $push: '$status' }
        }
      },
      {
        $match: {
          count: { $gt: 1 }
        }
      },
      {
        $sort: { count: -1 }
      }
    ]).toArray()
    
    if (duplicates.length === 0) {
      console.log('✅ No se encontraron UUIDs duplicados')
      return
    }
    
    console.log(`⚠️  Encontrados ${duplicates.length} UUIDs duplicados\n`)
    
    let totalDuplicateRecords = 0
    
    // Mostrar detalles de duplicados
    for (const dup of duplicates.slice(0, 20)) { // Mostrar solo primeros 20
      totalDuplicateRecords += (dup.count - 1) // -1 porque uno debe quedarse
      
      console.log(`UUID: ${dup._id.uuid}`)
      console.log(`  DB Origen: ${dup._id.dbOrigen}`)
      console.log(`  Cantidad de registros: ${dup.count}`)
      console.log(`  Statuses: ${dup.statuses.join(', ')}`)
      console.log(`  Fechas: ${dup.fechas.map(f => f?.toISOString() || 'null').join(', ')}`)
      console.log('')
    }
    
    if (duplicates.length > 20) {
      console.log(`... y ${duplicates.length - 20} UUIDs duplicados más\n`)
    }
    
    console.log(`📊 Resumen:`)
    console.log(`   UUIDs únicos duplicados: ${duplicates.length}`)
    console.log(`   Total de registros duplicados: ${totalDuplicateRecords}`)
    console.log(`   Registros que se pueden eliminar: ${totalDuplicateRecords}`)
    
    // Estadísticas por status
    const statusStats = {}
    for (const dup of duplicates) {
      for (const status of dup.statuses) {
        statusStats[status] = (statusStats[status] || 0) + 1
      }
    }
    
    console.log(`\n📈 Distribución por status:`)
    for (const [status, count] of Object.entries(statusStats)) {
      console.log(`   ${status}: ${count}`)
    }
    
    if (DELETE_DUPLICATES) {
      console.log(`\n🗑️  Eliminando duplicados (dejando el más reciente)...\n`)
      
      let deletedCount = 0
      
      for (const dup of duplicates) {
        // Ordenar IDs por fecha (más reciente primero)
        const sortedIds = dup.ids
          .map((id, index) => ({ id, fecha: dup.fechas[index] }))
          .sort((a, b) => {
            if (!a.fecha) return 1
            if (!b.fecha) return -1
            return b.fecha - a.fecha
          })
        
        // Eliminar todos excepto el más reciente
        const idsToDelete = sortedIds.slice(1).map(item => item.id)
        
        if (idsToDelete.length > 0) {
          const result = await historyCol.deleteMany({
            _id: { $in: idsToDelete }
          })
          deletedCount += result.deletedCount
        }
      }
      
      console.log(`✅ Eliminados ${deletedCount} registros duplicados`)
      console.log(`✅ Se mantuvieron ${duplicates.length} registros (los más recientes)`)
    } else {
      console.log(`\n💡 Para eliminar duplicados, ejecuta:`)
      console.log(`   node test/find-duplicates.js --delete`)
    }
    
  } catch (error) {
    console.error('❌ Error:', error.message)
  } finally {
    await client.close()
  }
}

findDuplicates()
