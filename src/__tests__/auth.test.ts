import bcrypt from 'bcryptjs'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findFirstMock, updateMock } = vi.hoisted(() => ({
  findFirstMock: vi.fn(),
  updateMock: vi.fn(),
}))

vi.mock('../database/prisma.js', () => ({
  prisma: {
    usuarios: {
      findFirst: findFirstMock,
      update: updateMock,
    },
  },
}))

import { app } from '../app.js'

describe('POST /api/auth/login', () => {
  beforeEach(() => {
    findFirstMock.mockReset()
    updateMock.mockReset()
  })

  it('inicia sesión con credenciales válidas', async () => {
    const user = {
      id: '3b9930a8-31fa-4813-9845-2db6044719ea',
      nombres: 'Diego',
      apellidos: 'Estrada',
      email: 'diegoalejandroestrada4@gmail.com',
      password_hash: await bcrypt.hash('contraseña-correcta', 4),
      rol: 'administrador',
    }

    findFirstMock.mockResolvedValue(user)
    updateMock.mockResolvedValue({
      id: user.id,
      nombres: user.nombres,
      apellidos: user.apellidos,
      email: user.email,
      rol: user.rol,
    })

    const response = await request(app).post('/api/auth/login').send({
      usuario: 'diegoalejandroestrada4@gmail.com',
      password: 'contraseña-correcta',
    })

    expect(response.status).toBe(200)
    expect(response.body.user).toMatchObject({
      nombres: 'Diego',
      rol: 'administrador',
    })
    expect(response.body.user).not.toHaveProperty('password_hash')
    expect(response.body.session.token).toBeTypeOf('string')
    expect(Date.parse(response.body.session.expiresAt)).toBeGreaterThan(Date.now())
  })

  it('rechaza credenciales incorrectas', async () => {
    findFirstMock.mockResolvedValue({
      id: '3b9930a8-31fa-4813-9845-2db6044719ea',
      password_hash: await bcrypt.hash('contraseña-correcta', 4),
    })

    const response = await request(app).post('/api/auth/login').send({
      usuario: 'diegoalejandroestrada4@gmail.com',
      password: 'incorrecta',
    })

    expect(response.status).toBe(401)
    expect(response.body.error).toBe('invalid_credentials')
  })

  it('requiere usuario y contraseña', async () => {
    const response = await request(app).post('/api/auth/login').send({})

    expect(response.status).toBe(400)
    expect(findFirstMock).not.toHaveBeenCalled()
  })
})
