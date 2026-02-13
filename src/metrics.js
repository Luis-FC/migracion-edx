import client from 'prom-client'

export const register = new client.Registry()

client.collectDefaultMetrics({ register })

export const docsProcessed = new client.Counter({
  name: 'docs_processed_total',
  help: 'Documentos procesados'
})

export const docsSent = new client.Counter({
  name: 'docs_sent_total',
  help: 'Documentos enviados correctamente'
})

export const docsFailed = new client.Counter({
  name: 'docs_failed_total',
  help: 'Documentos fallidos'
})

export const apiLatency = new client.Histogram({
  name: 'api_latency_ms',
  help: 'Latencia API en ms',
  buckets: [200, 500, 1000, 2000, 5000, 10000]
})

export const docsInProgress = new client.Gauge({
  name: 'docs_in_progress',
  help: 'Documentos en proceso'
})

export const fileReadLatency = new client.Histogram({
  name: 'file_read_latency_ms',
  help: 'Latencia de lectura de archivos en ms',
  buckets: [10, 50, 100, 200, 500, 1000, 2000]
})

export const docProcessingLatency = new client.Histogram({
  name: 'doc_processing_latency_ms',
  help: 'Latencia total de procesamiento por documento (lectura + API + registro)',
  buckets: [500, 1000, 2000, 5000, 10000, 20000, 30000]
})

export const apiCallLatency = new client.Histogram({
  name: 'api_call_latency_ms',
  help: 'Latencia de una sola llamada al API (sin reintentos)',
  buckets: [200, 500, 1000, 2000, 5000, 10000]
})

register.registerMetric(docsProcessed)
register.registerMetric(docsSent)
register.registerMetric(docsFailed)
register.registerMetric(apiLatency)
register.registerMetric(docsInProgress)
register.registerMetric(fileReadLatency)
register.registerMetric(docProcessingLatency)
register.registerMetric(apiCallLatency)