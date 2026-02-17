import 'dotenv/config'

function validateEnv(key) {
  const value = process.env[key]
  if (!value) {
    throw new Error(`❌ Variable de entorno requerida no encontrada: ${key}`)
  }
  return value
}

export const config = {
  // MongoDB
  mongoUri: validateEnv('MONGO_URI'),
  
  // API
  apiKey: validateEnv('API_KEY'),
  apiKeyDev: process.env.API_KEY_DEV || '',
  apiUrl: process.env.API_URL || 'http://10.0.0.13:8000/',
  
  // Flags
  dryRun: process.env.DRY_RUN === 'true',
  resume: process.env.RESUME !== 'false',
  
  // Performance
  concurrency: parseInt(process.env.CONCURRENCY || '30', 10),
  bulkSize: parseInt(process.env.BULK_SIZE || '100', 10), // Reducido de 500 a 100
  batchMultiplier: parseFloat(process.env.BATCH_MULTIPLIER || '2.5'),
  cursorBatchMultiplier: parseInt(process.env.CURSOR_BATCH_MULTIPLIER || '10', 10),
  
  // Timeouts y reintentos
  apiTimeout: parseInt(process.env.API_TIMEOUT || '10000', 10),
  apiTimeoutMin: parseInt(process.env.API_TIMEOUT_MIN || '5000', 10),
  apiTimeoutMax: parseInt(process.env.API_TIMEOUT_MAX || '60000', 10),
  apiTimeoutPerKB: parseInt(process.env.API_TIMEOUT_PER_KB || '50', 10),
  apiRateLimit: parseInt(process.env.API_RATE_LIMIT || '0', 10), // 0 = sin límite
  maxRetries: parseInt(process.env.MAX_RETRIES || '5', 10),
  circuitBreakerThreshold: parseInt(process.env.CIRCUIT_BREAKER_THRESHOLD || '10', 10),
  circuitBreakerTimeout: parseInt(process.env.CIRCUIT_BREAKER_TIMEOUT || '300000', 10),
  zombieThreshold: parseInt(process.env.ZOMBIE_THRESHOLD || '5', 10),
  
  // Logs
  logInterval: parseInt(process.env.LOG_INTERVAL || '300000', 10), // 5 min
  metricsPort: parseInt(process.env.METRICS_PORT || '3000', 10),
  enableMetricsServer: process.env.ENABLE_METRICS_SERVER !== 'false', // Activado por defecto
  
  // Limpieza
  maxProcessedTimestamps: parseInt(process.env.MAX_PROCESSED_TIMESTAMPS || '10000', 10),
  
  // Cache
  fileCacheSize: parseInt(process.env.FILE_CACHE_SIZE || '1000', 10),
  
  // Workers para lectura de archivos
  useFileWorkers: process.env.USE_FILE_WORKERS === 'true',
  fileWorkerPoolSize: parseInt(process.env.FILE_WORKER_POOL_SIZE || '4', 10),
  
  // Pre-carga de archivos (lectura anticipada)
  enablePrefetch: process.env.ENABLE_PREFETCH === 'true',
  prefetchBatchSize: parseInt(process.env.PREFETCH_BATCH_SIZE || '50', 10)
}

// Valores calculados
config.batchSize = Math.floor(config.concurrency * config.batchMultiplier)
config.cursorBatch = config.concurrency * config.cursorBatchMultiplier

console.log('✅ Configuración cargada correctamente')
console.log(`   Concurrencia: ${config.concurrency}`)
console.log(`   Batch size: ${config.batchSize}`)
console.log(`   Cursor batch: ${config.cursorBatch}`)
console.log(`   Bulk size: ${config.bulkSize}`)

if (config.apiRateLimit > 0) {
  console.log(`   ⏱️  Rate limit: ${config.apiRateLimit} requests/segundo`)
}