import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSessionToken } from '../auth/session-token.js'

const {
  findManyMock,
  transactionMock,
  transactionClient,
  brandFindMock,
  brandCreateMock,
  modelFindMock,
  modelCreateMock,
  lineFindMock,
  lineCreateMock,
  motorcycleCreateMock,
  motorcycleFindFirstMock,
  repairFindManyMock,
  repairCreateMock,
  repairAggregateMock,
  lockedMotorcycleMock,
  executeRawMock,
  motorcycleUpdateMock,
  costsMock,
  inventoryCostsMock,
  finalPhotoCountMock,
} = vi.hoisted(() => {
  const brandFind = vi.fn()
  const brandCreate = vi.fn()
  const modelFind = vi.fn()
  const modelCreate = vi.fn()
  const lineFind = vi.fn()
  const lineCreate = vi.fn()
  const motorcycleCreate = vi.fn()
  const motorcycleUpdate = vi.fn()
  const lockedMotorcycle = vi.fn()
  const executeRaw = vi.fn()
  const repairCreate = vi.fn()
  const repairAggregate = vi.fn()
  const costs = vi.fn()
  const finalPhotoCount = vi.fn()

  return {
    findManyMock: vi.fn(),
    transactionMock: vi.fn(),
    brandFindMock: brandFind,
    brandCreateMock: brandCreate,
    modelFindMock: modelFind,
    modelCreateMock: modelCreate,
    lineFindMock: lineFind,
    lineCreateMock: lineCreate,
    motorcycleCreateMock: motorcycleCreate,
    motorcycleFindFirstMock: vi.fn(),
    repairFindManyMock: vi.fn(),
    repairCreateMock: repairCreate,
    repairAggregateMock: repairAggregate,
    lockedMotorcycleMock: lockedMotorcycle,
    executeRawMock: executeRaw,
    motorcycleUpdateMock: motorcycleUpdate,
    costsMock: costs,
    inventoryCostsMock: vi.fn(),
    finalPhotoCountMock: finalPhotoCount,
    transactionClient: {
      marcas: { findFirst: brandFind, create: brandCreate },
      modelos: { findFirst: modelFind, create: modelCreate },
      lineas: { findFirst: lineFind, create: lineCreate },
      motocicletas: { create: motorcycleCreate, update: motorcycleUpdate },
      reparaciones: { create: repairCreate, aggregate: repairAggregate },
      fotografias: { count: finalPhotoCount },
      vw_costos_motocicletas: { findFirstOrThrow: costs },
      $queryRaw: lockedMotorcycle,
      $executeRaw: executeRaw,
    },
  }
})

vi.mock('../database/prisma.js', () => ({
  prisma: {
    motocicletas: {
      findMany: findManyMock,
      findFirst: motorcycleFindFirstMock,
    },
    reparaciones: {
      findMany: repairFindManyMock,
      create: repairCreateMock,
      aggregate: repairAggregateMock,
    },
    vw_costos_motocicletas: { findMany: inventoryCostsMock },
    $transaction: transactionMock,
  },
}))

import { app } from '../app.js'

beforeEach(() => {
  transactionMock.mockReset()
  brandFindMock.mockReset()
  brandCreateMock.mockReset()
  modelFindMock.mockReset()
  modelCreateMock.mockReset()
  lineFindMock.mockReset()
  lineCreateMock.mockReset()
  motorcycleCreateMock.mockReset()
  motorcycleFindFirstMock.mockReset()
  repairFindManyMock.mockReset()
  repairCreateMock.mockReset()
  repairAggregateMock.mockReset()
  lockedMotorcycleMock.mockReset()
  executeRawMock.mockReset()
  motorcycleUpdateMock.mockReset()
  costsMock.mockReset()
  inventoryCostsMock.mockReset().mockResolvedValue([])
  finalPhotoCountMock.mockReset()
  transactionMock.mockImplementation(
    (callback: (transaction: typeof transactionClient) => unknown) =>
      callback(transactionClient),
  )
})

describe('GET /api/inventario/motocicletas', () => {
  beforeEach(() => {
    findManyMock.mockReset()
  })

  it('requiere una sesión válida', async () => {
    const response = await request(app).get('/api/inventario/motocicletas')

    expect(response.status).toBe(401)
    expect(findManyMock).not.toHaveBeenCalled()
  })

  it('devuelve las motocicletas con sus fotografías', async () => {
    inventoryCostsMock.mockResolvedValue([
      {
        motocicleta_id: '5033cb79-61da-4204-9625-ca251cdac1bf',
        costo_reparaciones: { toFixed: () => '325.50' },
        inversion_total: { toFixed: () => '8825.50' },
      },
    ])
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
      costoReparaciones: '325.50',
      inversionTotal: '8825.50',
    })
    expect(response.body.items[0].fotografias).toHaveLength(1)
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { necesita_reparacion: false } }),
    )
  })
})

describe('GET /api/inventario/motocicletas/en-reparacion', () => {
  beforeEach(() => {
    findManyMock.mockReset()
  })

  it('requiere una sesión válida', async () => {
    const response = await request(app).get(
      '/api/inventario/motocicletas/en-reparacion',
    )

    expect(response.status).toBe(401)
    expect(findManyMock).not.toHaveBeenCalled()
  })

  it('consulta las motocicletas marcadas para reparación', async () => {
    findManyMock.mockResolvedValue([
      {
        id: '5033cb79-61da-4204-9625-ca251cdac1bf',
        anio: 2024,
        color: 'Negro',
        kilometraje: 1200,
        estado: 'en_reparacion',
        precio_publicado: { toString: () => '10500.00' },
        descripcion_comercial: 'Motocicleta en proceso de reparación',
        fecha_estimada_ingreso: new Date('2026-12-20T00:00:00.000Z'),
        lineas: {
          nombre: 'Street 750',
          cilindrada: 750,
          modelos: {
            nombre: 'Sin modelo especificado',
            marcas: { nombre: 'Harley-Davidson' },
          },
        },
        fotografias: [{ url: 'https://imagenes.example/moto.jpg' }],
      },
    ])

    const token = createSessionToken(
      '3b9930a8-31fa-4813-9845-2db6044719ea',
      'administrador',
    ).token
    const response = await request(app)
      .get('/api/inventario/motocicletas/en-reparacion')
      .set('Authorization', `Bearer ${token}`)

    expect(response.status).toBe(200)
    expect(response.body.items[0]).toMatchObject({
      marca: 'Harley-Davidson',
      linea: 'Street 750',
      estado: 'en_reparacion',
      precioPublicado: '10500.00',
      fotografiaPrincipal: 'https://imagenes.example/moto.jpg',
    })
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { necesita_reparacion: true } }),
    )
  })
})

describe('POST /api/inventario/motocicletas', () => {
  const validMotorcycle = {
    vin: '1HD1AAAA1AB123456',
    marca: 'Harley-Davidson',
    linea: 'Heritage Classic',
    anio: 2024,
    precioCompra: '85000.50',
    fechaCompra: '2026-12-17',
    necesitaReparacion: true,
  }

  it('requiere una sesión válida', async () => {
    const response = await request(app)
      .post('/api/inventario/motocicletas')
      .send(validMotorcycle)

    expect(response.status).toBe(401)
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('valida todos los campos obligatorios', async () => {
    const token = createSessionToken(
      '3b9930a8-31fa-4813-9845-2db6044719ea',
      'administrador',
    ).token
    const response = await request(app)
      .post('/api/inventario/motocicletas')
      .set('Authorization', `Bearer ${token}`)
      .send({ marca: 'Honda' })

    expect(response.status).toBe(400)
    expect(transactionMock).not.toHaveBeenCalled()
  })

  it('crea el catálogo necesario y guarda la motocicleta', async () => {
    brandFindMock.mockResolvedValue(null)
    brandCreateMock.mockResolvedValue({
      id: 'f1a34d68-04cd-47b9-889a-802834dfe08f',
      nombre: 'Harley-Davidson',
    })
    modelFindMock.mockResolvedValue(null)
    modelCreateMock.mockResolvedValue({
      id: '32af1351-37b6-4c93-bd22-c7c251df472a',
      nombre: 'Sin modelo especificado',
    })
    lineFindMock.mockResolvedValue(null)
    lineCreateMock.mockResolvedValue({
      id: '5a1ca9ec-018c-427f-97b9-2f9c94d1eb15',
      nombre: 'Heritage Classic',
    })
    motorcycleCreateMock.mockResolvedValue({
      id: '5033cb79-61da-4204-9625-ca251cdac1bf',
      vin: validMotorcycle.vin,
      anio: validMotorcycle.anio,
      fecha_compra: new Date('2026-12-17T00:00:00.000Z'),
      costo_compra: { toString: () => '85000.50' },
      estado: 'en_reparacion',
      necesita_reparacion: true,
      created_at: new Date('2026-12-17T18:30:00.000Z'),
    })

    const userId = '3b9930a8-31fa-4813-9845-2db6044719ea'
    const token = createSessionToken(userId, 'administrador').token
    const response = await request(app)
      .post('/api/inventario/motocicletas')
      .set('Authorization', `Bearer ${token}`)
      .send(validMotorcycle)

    expect(response.status).toBe(201)
    expect(response.body.item).toMatchObject({
      vin: validMotorcycle.vin,
      marca: 'Harley-Davidson',
      linea: 'Heritage Classic',
      anio: 2024,
      precioCompra: '85000.50',
      estado: 'en_reparacion',
      necesitaReparacion: true,
    })
    expect(motorcycleCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          vin: validMotorcycle.vin,
          creado_por: userId,
          estado: 'en_reparacion',
          necesita_reparacion: true,
        }),
      }),
    )
    expect(modelCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ nombre: 'Sin modelo especificado' }),
      }),
    )
  })
})

describe('reparaciones de una motocicleta', () => {
  const motorcycleId = '5033cb79-61da-4204-9625-ca251cdac1bf'
  const userId = '3b9930a8-31fa-4813-9845-2db6044719ea'

  it('requiere una sesión válida para consultar el historial', async () => {
    const response = await request(app).get(
      `/api/inventario/motocicletas/${motorcycleId}/reparaciones`,
    )

    expect(response.status).toBe(401)
    expect(motorcycleFindFirstMock).not.toHaveBeenCalled()
  })

  it('requiere el tipo y un costo válido en quetzales', async () => {
    const token = createSessionToken(userId, 'administrador').token
    const response = await request(app)
      .post(`/api/inventario/motocicletas/${motorcycleId}/reparaciones`)
      .set('Authorization', `Bearer ${token}`)
      .send({ tipo: '   ', costo: '10.999' })

    expect(response.status).toBe(400)
    expect(repairCreateMock).not.toHaveBeenCalled()
  })

  it('devuelve el historial y el costo acumulado por separado', async () => {
    motorcycleFindFirstMock.mockResolvedValue({ id: motorcycleId })
    repairFindManyMock.mockResolvedValue([
      {
        id: 'bbfbc63f-4c69-49a5-aacb-d6f95935aad4',
        titulo: 'CAMBIO DE ACEITE',
        costo_mano_obra: { toString: () => '350.00' },
        created_at: new Date('2026-12-18T15:30:00.000Z'),
      },
    ])
    repairAggregateMock.mockResolvedValue({
      _sum: { costo_mano_obra: { toString: () => '350.00' } },
    })

    const token = createSessionToken(userId, 'administrador').token
    const response = await request(app)
      .get(`/api/inventario/motocicletas/${motorcycleId}/reparaciones`)
      .set('Authorization', `Bearer ${token}`)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      items: [
        {
          id: 'bbfbc63f-4c69-49a5-aacb-d6f95935aad4',
          tipo: 'CAMBIO DE ACEITE',
          costo: '350.00',
          fecha: '2026-12-18T15:30:00.000Z',
        },
      ],
      costoTotal: '350.00',
    })
    expect(repairFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { motocicleta_id: motorcycleId } }),
    )
  })

  it('guarda cada reparación en mayúsculas y actualiza el total', async () => {
    lockedMotorcycleMock.mockResolvedValue([{ id: motorcycleId, necesita_reparacion: true }])
    repairCreateMock.mockResolvedValue({
      id: 'bbfbc63f-4c69-49a5-aacb-d6f95935aad4',
      titulo: 'CAMBIO DE ACEITE',
      costo_mano_obra: { toString: () => '350.00' },
      created_at: new Date('2026-12-18T15:30:00.000Z'),
    })
    repairAggregateMock.mockResolvedValue({
      _sum: { costo_mano_obra: { toString: () => '875.50' } },
    })

    const token = createSessionToken(userId, 'administrador').token
    const response = await request(app)
      .post(`/api/inventario/motocicletas/${motorcycleId}/reparaciones`)
      .set('Authorization', `Bearer ${token}`)
      .send({ tipo: 'cambio de aceite', costo: '350.00' })

    expect(response.status).toBe(201)
    expect(response.body).toMatchObject({
      item: { tipo: 'CAMBIO DE ACEITE', costo: '350.00' },
      costoTotal: '875.50',
    })
    expect(repairCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          motocicleta_id: motorcycleId,
          titulo: 'CAMBIO DE ACEITE',
          costo_mano_obra: '350.00',
          usuario_id: userId,
        }),
      }),
    )
  })

  it('no permite agregar reparaciones a una moto fuera del módulo', async () => {
    lockedMotorcycleMock.mockResolvedValue([{ id: motorcycleId, necesita_reparacion: false }])

    const token = createSessionToken(userId, 'administrador').token
    const response = await request(app)
      .post(`/api/inventario/motocicletas/${motorcycleId}/reparaciones`)
      .set('Authorization', `Bearer ${token}`)
      .send({ tipo: 'CAMBIO DE ACEITE', costo: '350.00' })

    expect(response.status).toBe(404)
    expect(repairCreateMock).not.toHaveBeenCalled()
  })
})

describe('POST /api/inventario/motocicletas/:id/finalizar-reparacion', () => {
  const motorcycleId = '5033cb79-61da-4204-9625-ca251cdac1bf'
  const photoId = 'bbfbc63f-4c69-49a5-aacb-d6f95935aad4'
  const userId = '3b9930a8-31fa-4813-9845-2db6044719ea'
  const path = `/api/inventario/motocicletas/${motorcycleId}/finalizar-reparacion`
  const requestFinish = () => request(app).post(path).set(
    'Authorization', `Bearer ${createSessionToken(userId, 'administrador').token}`,
  )

  beforeEach(() => {
    costsMock.mockResolvedValue({
      costo_compra: { toFixed: () => '8500.00' },
      costo_reparaciones: { toFixed: () => '325.50' },
      inversion_total: { toFixed: () => '8825.50' },
    })
    lockedMotorcycleMock.mockResolvedValue([
      { id: motorcycleId, necesita_reparacion: true, estado: 'en_reparacion' },
    ])
  })

  it('finaliza sin exigir fotos y conserva el costo de compra y de reparación', async () => {
    const response = await requestFinish()

    expect(response.status).toBe(200)
    expect(response.body.item).toEqual({
      id: motorcycleId,
      costoCompra: '8500.00',
      costoReparaciones: '325.50',
      inversionTotal: '8825.50',
    })
    expect(executeRawMock).toHaveBeenCalledTimes(2)
    expect(executeRawMock.mock.calls[0]?.[0].join('')).toContain("SET estado = 'finalizada'")
    expect(executeRawMock.mock.calls[1]?.[0].join('')).toContain("'disponible'")
    expect(motorcycleUpdateMock).toHaveBeenCalledWith({
      where: { id: motorcycleId },
      data: { necesita_reparacion: false },
      select: { id: true },
    })
  })

  it('no saca la moto del taller si falta registrar una foto final seleccionada', async () => {
    finalPhotoCountMock.mockResolvedValue(0)
    const response = await requestFinish().send({ fotoIds: [photoId] })

    expect(response.status).toBe(409)
    expect(finalPhotoCountMock).toHaveBeenCalledWith({
      where: { id: { in: [photoId] }, motocicleta_id: motorcycleId, tipo: 'resultado_final' },
    })
    expect(executeRawMock).not.toHaveBeenCalled()
    expect(motorcycleUpdateMock).not.toHaveBeenCalled()
  })

  it('puede reintentarse después de que la moto ya pasó a inventario', async () => {
    lockedMotorcycleMock.mockResolvedValue([
      { id: motorcycleId, necesita_reparacion: false, estado: 'disponible' },
    ])
    const response = await requestFinish()

    expect(response.status).toBe(200)
    expect(response.body.item.inversionTotal).toBe('8825.50')
    expect(executeRawMock).not.toHaveBeenCalled()
    expect(motorcycleUpdateMock).not.toHaveBeenCalled()
  })
})
