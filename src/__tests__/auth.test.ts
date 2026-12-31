import bcrypt from 'bcryptjs'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findFirstMock, updateMock, updateManyMock } = vi.hoisted(() => ({
  findFirstMock: vi.fn(),
  updateMock: vi.fn(),
  updateManyMock: vi.fn(),
}))

vi.mock('../database/prisma.js', () => ({
  prisma: {
    usuarios: {
      findFirst: findFirstMock,
      update: updateMock,
      updateMany: updateManyMock,
    },
  },
}))

import { app } from '../app.js'
import { createSessionToken } from '../auth/session-token.js'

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

describe('POST /api/auth/contrasena', () => {
  const user = {
    id: '70ac5ad7-8319-4900-81eb-a58a20800c56',
    nombres: 'Persona',
    apellidos: 'De Prueba',
    email: 'cambio@example.com',
    rol: 'consulta',
  }
  const authorization = `Bearer ${createSessionToken(user.id, user.rol).token}`

  beforeEach(() => {
    findFirstMock.mockReset()
    updateMock.mockReset()
    updateManyMock.mockReset()
  })

  it('requiere sesión y valida longitud y confirmación', async () => {
    await request(app).post('/api/auth/contrasena').send({ password: 'abc123', confirmation: 'abc123' }).expect(401)
    await request(app).post('/api/auth/contrasena').set('Authorization', authorization)
      .send({ password: '😀😀😀😀😀', confirmation: '😀😀😀😀😀' }).expect(400)
    await request(app).post('/api/auth/contrasena').set('Authorization', authorization)
      .send({ password: 'abc123', confirmation: 'def123' }).expect(400)
    expect(updateManyMock).not.toHaveBeenCalled()
  })

  it('actualiza únicamente la cuenta activa de la sesión y autentica la nueva contraseña completa', async () => {
    const oldPassword = 'clave-anterior'
    let storedHash = await bcrypt.hash(oldPassword, 4)
    findFirstMock.mockImplementation(async () => ({ ...user, password_hash: storedHash }))
    updateMock.mockResolvedValue(user)
    updateManyMock.mockImplementation(async ({ where, data }) => {
      expect(where).toEqual({ id: user.id, activo: true })
      expect(data.password_hash).not.toBe(oldPassword)
      storedHash = data.password_hash
      return { count: 1 }
    })

    const password = 'á🙂'.repeat(110) + '  '
    await request(app).post('/api/auth/contrasena').set('Authorization', authorization)
      .send({ password, confirmation: password, id: 'aa0c1b3e-daea-460f-9982-91ed3df45d2e' }).expect(204)
    expect(storedHash).not.toBe(password)
    await request(app).post('/api/auth/login').send({ usuario: user.email, password: oldPassword }).expect(401)
    await request(app).post('/api/auth/login').send({ usuario: user.email, password: password.trim() }).expect(401)
    await request(app).post('/api/auth/login').send({ usuario: user.email, password }).expect(200)
  })

  it('acepta una contraseña de seis caracteres sin reglas de composición', async () => {
    const password = 'áéíóúñ'
    updateManyMock.mockResolvedValue({ count: 1 })
    await request(app).post('/api/auth/contrasena').set('Authorization', authorization)
      .send({ password, confirmation: password }).expect(204)
    const storedHash = updateManyMock.mock.calls[0]![0].data.password_hash
    expect(storedHash).not.toBe(password)
    findFirstMock.mockResolvedValue({ ...user, password_hash: storedHash })
    updateMock.mockResolvedValue(user)
    await request(app).post('/api/auth/login').send({ usuario: user.email, password }).expect(200)
  })
})
