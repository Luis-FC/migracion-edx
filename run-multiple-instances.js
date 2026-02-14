#!/usr/bin/env node

/**
 * Script para ejecutar múltiples instancias del procesador
 * Divide automáticamente los RFCs entre las instancias
 */

import { spawn } from 'child_process'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const TOTAL_INSTANCES = parseInt(process.env.INSTANCES || '6', 10)
const CONCURRENCY_PER_INSTANCE = parseInt(process.env.CONCURRENCY || '8', 10)

console.log(`
╔════════════════════════════════════════════════════════════════╗
║        🚀 ESCALAMIENTO HORIZONTAL - MÚLTIPLES INSTANCIAS       ║
╚════════════════════════════════════════════════════════════════╝

📊 Configuración:
   Instancias: ${TOTAL_INSTANCES}
   CONCURRENCY por instancia: ${CONCURRENCY_PER_INSTANCE}
   Total requests simultáneos: ${TOTAL_INSTANCES * CONCURRENCY_PER_INSTANCE}

⚠️  IMPORTANTE:
   Verifica que el API pueda manejar ${TOTAL_INSTANCES * CONCURRENCY_PER_INSTANCE} requests simultáneos
   Si el API colapsa, reduce CONCURRENCY o INSTANCES

🚀 Iniciando instancias...
`)

const processes = []

for (let i = 1; i <= TOTAL_INSTANCES; i++) {
  const env = {
    ...process.env,
    INSTANCE_ID: i.toString(),
    TOTAL_INSTANCES: TOTAL_INSTANCES.toString(),
    CONCURRENCY: CONCURRENCY_PER_INSTANCE.toString(),
    // Cada instancia usa un puerto diferente para métricas
    METRICS_PORT: (3000 + i - 1).toString()
  }

  console.log(`\n📦 Instancia ${i}/${TOTAL_INSTANCES}:`)
  console.log(`   Puerto métricas: ${env.METRICS_PORT}`)
  console.log(`   CONCURRENCY: ${env.CONCURRENCY}`)

  const child = spawn('node', ['index.js'], {
    env,
    stdio: ['inherit', 'pipe', 'pipe']
  })

  // Prefijo para logs
  const prefix = `[Instance ${i}]`

  child.stdout.on('data', (data) => {
    const lines = data.toString().split('\n')
    lines.forEach(line => {
      if (line.trim()) {
        console.log(`${prefix} ${line}`)
      }
    })
  })

  child.stderr.on('data', (data) => {
    const lines = data.toString().split('\n')
    lines.forEach(line => {
      if (line.trim()) {
        console.error(`${prefix} ❌ ${line}`)
      }
    })
  })

  child.on('exit', (code) => {
    console.log(`\n${prefix} Terminó con código ${code}`)
  })

  processes.push(child)
}

console.log(`
\n✅ ${TOTAL_INSTANCES} instancias iniciadas

📊 Métricas Prometheus:
${processes.map((_, i) => `   Instance ${i + 1}: http://localhost:${3000 + i}/metrics`).join('\n')}

⏹️  Para detener todas las instancias: Ctrl+C
`)

// Manejar Ctrl+C
process.on('SIGINT', () => {
  console.log('\n\n⏹️  Deteniendo todas las instancias...')
  processes.forEach((child, i) => {
    console.log(`   Deteniendo instancia ${i + 1}...`)
    child.kill('SIGTERM')
  })
  
  setTimeout(() => {
    console.log('\n✅ Todas las instancias detenidas')
    process.exit(0)
  }, 2000)
})

// Esperar a que todas terminen
Promise.all(processes.map(child => {
  return new Promise(resolve => {
    child.on('exit', resolve)
  })
})).then(() => {
  console.log('\n✅ Todas las instancias terminaron')
  process.exit(0)
})
