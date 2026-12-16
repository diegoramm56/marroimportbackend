import { Router } from 'express'
import { prisma } from '../database/prisma.js'

export const healthRouter = Router()

healthRouter.get('/', (_request, response) => {
  response.json({
    status: 'ok',
    service: 'marro-import-api',
    timestamp: new Date().toISOString(),
  })
})
healthRouter.get('/database', async (_request, response, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    response.json({ status: 'ok', database: 'connected' })
  } catch (error) {
    next(error)
  }
})
