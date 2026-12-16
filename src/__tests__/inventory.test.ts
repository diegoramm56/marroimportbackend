import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSessionToken } from '../auth/session-token.js'

const { findManyMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
}))

vi.mock('../database/prisma.js', () => ({
  prisma: {
    motocicletas: { findMany: findManyMock },
  },
}))

import { app } from '../app.js'

describe('GET /api/inventario/motocicletas', () => {
  beforeEach(() => findManyMock.mockReset())

  it('requiere una sesión válida', async () => {
    const response = await request(app).get('/api/inventario/motocicletas')

    expect(response.status).toBe(401)
    expect(findManyMock).not.toHaveBeenCalled()
  })

  it('devuelve las motocicletas con sus fotografías', async () => {
    findManyMock.mockResolvedValue([
      {
        id: '5033cb79-61da-4204-9625-ca251cdac1bf',
        vin: '1HD1AAAA1AB123456',
        anio: 2024,
        color: 'Negro',
        kilometraje: 1200,
        numero_motor: 'MOTOR-01',
        fecha_compra: new Date('2026-11-01T00:00:00.000Z'),
        fecha_estimada_ingreso: null,
        fecha_ingreso_pais: null,
        costo_compra: { toString: () => '8500.00' },
        precio_publicado: { toString: () => '10500.00' },
        estado: 'disponible',
        descripcion_comercial: null,
        observaciones: null,
        visible_catalogo: true,
        created_at: new Date('2026-11-02T12:00:00.000Z'),
        lineas: {
          nombre: 'Street 750',
          cilindrada: 750,
          modelos: {
            nombre: 'Street',
            marcas: { nombre: 'Harley-Davidson' },
          },
        },
        fotografias: [
          {
            id: 'a9c9dfa9-cda3-49c7-9b73-0a5d29718ceb',
            url: 'https://imagenes.example/moto.jpg',
            tipo: 'exterior',
            descripcion: 'Vista frontal',
            es_principal: true,
            orden: 0,
          },
        ],
      },
    ])

    const token = createSessionToken(
      '3b9930a8-31fa-4813-9845-2db6044719ea',
      'administrador',
    ).token
    const response = await request(app)
      .get('/api/inventario/motocicletas')
      .set('Authorization', `Bearer ${token}`)

    expect(response.status).toBe(200)
    expect(response.body.items[0]).toMatchObject({
      marca: 'Harley-Davidson',
      linea: 'Street 750',
      costoCompra: '8500.00',
    })
    expect(response.body.items[0].fotografias).toHaveLength(1)
  })
})
