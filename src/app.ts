import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { env } from './config/env.js'
import { errorHandler, notFoundHandler } from './middleware/error-handler.js'
import { authRouter } from './routes/auth.js'
import { catalogRouter } from './routes/catalog.js'
import { healthRouter } from './routes/health.js'
import { inventoryRouter } from './routes/inventory.js'
import { reportsRouter } from './routes/reports.js'

export const app = express()

const allowedOrigins = env.CORS_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

app.disable('x-powered-by')
app.use(helmet())
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
)
app.use(express.json({ limit: '1mb' }))
app.use(express.urlencoded({ extended: true, limit: '1mb' }))

app.get('/api', (_request, response) => {
  response.json({
    name: 'Marro Import API',
    version: '0.1.0',
  })
})
app.use('/api/auth', authRouter)
app.use('/api/catalogo', catalogRouter)
app.use('/api/health', healthRouter)
app.use('/api/inventario', inventoryRouter)
app.use('/api/reportes', reportsRouter)

app.use(notFoundHandler)
app.use(errorHandler)
