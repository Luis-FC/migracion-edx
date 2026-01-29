import axios from 'axios'
import 'dotenv/config'
import { apiLatency } from './metrics.js'

const { API_KEY, DRY_RUN } = process.env

const API_URL = 'https://bigdata-prod.edxsolutions.com/upload_documents/'

const sleep = ms => new Promise(r => setTimeout(r, ms))

export async function enviarAPI(endpoint, payload, intento = 1) {

  if (DRY_RUN === 'true')
    return { simulated: true }

  const stopTimer = apiLatency.startTimer()

  try {
    return await axios.post(API_URL + endpoint, payload, {
      headers: {
        'X-API-Key': API_KEY,
        'Content-Type': 'application/json'
      },
      timeout: 30000
    })
  } catch (err) {

    if (intento <= 5) {
      const backoff = 2 ** intento * 1000
      await sleep(backoff)
      return enviarAPI(endpoint, payload, intento + 1)
    }

    throw err
  } finally {
    stopTimer()
  }
}