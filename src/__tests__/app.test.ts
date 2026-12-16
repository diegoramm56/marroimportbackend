import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { app } from '../app.js'

describe('API', () => {
  it('informa que el servicio está disponible', async () => {
    const response = await request(app).get('/api/health')

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      status: 'ok',
      service: 'marro-import-api',
    })
  })

  it('responde 404 en rutas desconocidas', async () => {
    const response = await request(app).get('/api/no-existe')

    expect(response.status).toBe(404)
    expect(response.body.error).toBe('not_found')
  })
})
