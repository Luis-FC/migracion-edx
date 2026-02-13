// Estadísticas de MongoDB
export const mongoStats = {
  cursorFetches: 0,
  documentsRead: 0,
  documentsSkipped: 0,
  bytesTransferred: 0,
  startedAt: Date.now()
}

export function trackCursorFetch(docCount, estimatedBytes) {
  mongoStats.cursorFetches++
  mongoStats.documentsRead += docCount
  mongoStats.bytesTransferred += estimatedBytes
}

export function trackDocumentSkipped() {
  mongoStats.documentsSkipped++
}

export function getMongoStats() {
  const elapsedMin = (Date.now() - mongoStats.startedAt) / 60000
  const docsPerMin = mongoStats.documentsRead / elapsedMin
  const mbTransferred = (mongoStats.bytesTransferred / 1024 / 1024).toFixed(2)
  
  return {
    ...mongoStats,
    elapsedMin: elapsedMin.toFixed(2),
    docsPerMin: docsPerMin.toFixed(2),
    mbTransferred
  }
}
