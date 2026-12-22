import { Router } from 'express'
import { photoUrl, photosRouter } from './photos.js'
import { z } from 'zod'
import type { SessionPayload } from '../auth/session-token.js'
import { prisma } from '../database/prisma.js'
import { requireSession } from '../middleware/require-session.js'

export const inventoryRouter = Router()

const unspecifiedModelName = 'Sin modelo especificado'

function isValidDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number)
  if (year === undefined || month === undefined || day === undefined) return false

  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

const createMotorcycleSchema = z.object({
  id: z.string().uuid().optional(),
  vin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-HJ-NPR-Z0-9]{17}$/),
  marca: z.string().trim().min(1).max(100),
  linea: z.string().trim().min(1).max(100),
  anio: z.number().int().min(1900).max(9999),
  precioCompra: z
    .string()
    .trim()
    .regex(/^\d{1,12}(?:\.\d{1,2})?$/),
  fechaCompra: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(isValidDate),
  necesitaReparacion: z.boolean(),
})

const motorcycleIdSchema = z.string().uuid()

const createRepairSchema = z.object({
  id: z.string().uuid().optional(),
  tipo: z
    .string()
    .trim()
    .min(1)
    .max(150)
    .transform((value) => value.toUpperCase()),
  costo: z
    .string()
    .trim()
    .regex(/^\d{1,12}(?:\.\d{1,2})?$/),
})

inventoryRouter.use(requireSession)
inventoryRouter.use(photosRouter)

inventoryRouter.get('/sincronizacion', (_request, response) => {
  response.json({ version: 1 })
})

inventoryRouter.post('/motocicletas', async (request, response, next) => {
  const input = createMotorcycleSchema.safeParse(request.body)

  if (!input.success) {
    response.status(400).json({
      error: 'invalid_request',
      message: 'Completa correctamente todos los campos obligatorios',
    })
    return
  }

  const session = response.locals.session as SessionPayload
  const {
    vin,
    marca,
    linea,
    anio,
    precioCompra,
    fechaCompra,
    necesitaReparacion,
  } = input.data

  try {
    const created = await prisma.$transaction(async (transaction) => {
      let brand = await transaction.marcas.findFirst({
        where: { nombre: { equals: marca, mode: 'insensitive' } },
        select: { id: true, nombre: true },
      })

      brand ??= await transaction.marcas.create({
        data: { nombre: marca },
        select: { id: true, nombre: true },
      })

      let model = await transaction.modelos.findFirst({
        where: {
          marca_id: brand.id,
          nombre: { equals: unspecifiedModelName, mode: 'insensitive' },
        },
        select: { id: true, nombre: true },
      })

      model ??= await transaction.modelos.create({
        data: { marca_id: brand.id, nombre: unspecifiedModelName },
        select: { id: true, nombre: true },
      })

      let motorcycleLine = await transaction.lineas.findFirst({
        where: {
          modelo_id: model.id,
          nombre: { equals: linea, mode: 'insensitive' },
        },
        select: { id: true, nombre: true },
      })

      motorcycleLine ??= await transaction.lineas.create({
        data: { modelo_id: model.id, nombre: linea },
        select: { id: true, nombre: true },
      })

      const motorcycle = await transaction.motocicletas.create({
        data: {
          ...(input.data.id ? { id: input.data.id } : {}),
          vin,
          linea_id: motorcycleLine.id,
          anio,
          fecha_compra: new Date(`${fechaCompra}T00:00:00.000Z`),
          costo_compra: precioCompra,
          necesita_reparacion: necesitaReparacion,
          creado_por: session.sub,
        },
        select: {
          id: true,
          vin: true,
          anio: true,
          fecha_compra: true,
          costo_compra: true,
          necesita_reparacion: true,
          created_at: true,
        },
      })

      return {
        ...motorcycle,
        marca: brand.nombre,
        linea: motorcycleLine.nombre,
      }
    })

    response.status(201).json({
      item: {
        id: created.id,
        vin: created.vin,
        marca: created.marca,
        linea: created.linea,
        anio: created.anio,
        precioCompra: created.costo_compra.toString(),
        fechaCompra: created.fecha_compra.toISOString(),
        necesitaReparacion: created.necesita_reparacion,
        creadoEn: created.created_at.toISOString(),
      },
    })
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    ) {
      response.status(409).json({
        error: 'duplicate_record',
        message: 'El VIN o los datos de catálogo ya se encuentran registrados',
      })
      return
    }

    next(error)
  }
})

inventoryRouter.get('/motocicletas/en-reparacion', async (_request, response, next) => {
  try {
    const motorcycles = await prisma.motocicletas.findMany({
      where: { necesita_reparacion: true },
      orderBy: [{ created_at: 'desc' }],
      select: {
        id: true,
        anio: true,
        color: true,
        kilometraje: true,
        estado: true,
        precio_publicado: true,
        descripcion_comercial: true,
        fecha_estimada_ingreso: true,
        lineas: {
          select: {
            nombre: true,
            cilindrada: true,
            modelos: {
              select: {
                nombre: true,
                marcas: { select: { nombre: true } },
              },
            },
          },
        },
        fotografias: {
          orderBy: [{ es_principal: 'desc' }, { orden: 'asc' }],
          take: 1,
          select: { url: true },
        },
      },
    })

    await Promise.all(motorcycles.flatMap(m => m.fotografias.map(async p => { p.url = await photoUrl(p.url) })))
    response.json({
      items: motorcycles.map((motorcycle) => ({
        id: motorcycle.id,
        marca: motorcycle.lineas.modelos.marcas.nombre,
        modelo: motorcycle.lineas.modelos.nombre,
        linea: motorcycle.lineas.nombre,
        cilindrada: motorcycle.lineas.cilindrada,
        anio: motorcycle.anio,
        color: motorcycle.color,
        kilometraje: motorcycle.kilometraje,
        estado: motorcycle.estado,
        precioPublicado: motorcycle.precio_publicado?.toString() ?? null,
        descripcionComercial: motorcycle.descripcion_comercial,
        fechaEstimadaIngreso:
          motorcycle.fecha_estimada_ingreso?.toISOString() ?? null,
        fotografiaPrincipal: motorcycle.fotografias[0]?.url ?? null,
      })),
    })
  } catch (error) {
    next(error)
  }
})

inventoryRouter.get(
  '/motocicletas/:motorcycleId/reparaciones',
  async (request, response, next) => {
    const motorcycleId = motorcycleIdSchema.safeParse(
      request.params.motorcycleId,
    )

    if (!motorcycleId.success) {
      response.status(400).json({
        error: 'invalid_request',
        message: 'La motocicleta indicada no es válida',
      })
      return
    }

    try {
      const motorcycle = await prisma.motocicletas.findFirst({
        where: { id: motorcycleId.data, necesita_reparacion: true },
        select: { id: true },
      })

      if (!motorcycle) {
        response.status(404).json({
          error: 'motorcycle_not_found',
          message: 'La motocicleta no está disponible en el módulo de reparación',
        })
        return
      }

      const [repairs, total] = await Promise.all([
        prisma.reparaciones.findMany({
          where: { motocicleta_id: motorcycle.id },
          orderBy: [{ created_at: 'desc' }],
          select: {
            id: true,
            titulo: true,
            fotos: { select: { id:true, object_key:true } },
            costo_mano_obra: true,
            created_at: true,
          },
        }),
        prisma.reparaciones.aggregate({
          where: { motocicleta_id: motorcycle.id },
          _sum: { costo_mano_obra: true },
        }),
      ])

      response.json({
        items: await Promise.all(repairs.map(async (repair) => ({
          ...(repair.fotos?.length ? { fotos: await Promise.all(repair.fotos.map(async f => ({id:f.id,url:await photoUrl("r2:"+f.object_key)}))) } : {}),
          id: repair.id,
          tipo: repair.titulo,
          costo: repair.costo_mano_obra.toString(),
          fecha: repair.created_at.toISOString(),
        }))),
        costoTotal: total._sum.costo_mano_obra?.toString() ?? '0.00',
      })
    } catch (error) {
      next(error)
    }
  },
)

inventoryRouter.post(
  '/motocicletas/:motorcycleId/reparaciones',
  async (request, response, next) => {
    const motorcycleId = motorcycleIdSchema.safeParse(
      request.params.motorcycleId,
    )
    const input = createRepairSchema.safeParse(request.body)

    if (!motorcycleId.success || !input.success) {
      response.status(400).json({
        error: 'invalid_request',
        message: 'Completa correctamente el tipo y el costo de la reparación',
      })
      return
    }

    try {
      const motorcycle = await prisma.motocicletas.findFirst({
        where: { id: motorcycleId.data, necesita_reparacion: true },
        select: { id: true },
      })

      if (!motorcycle) {
        response.status(404).json({
          error: 'motorcycle_not_found',
          message: 'La motocicleta no está disponible en el módulo de reparación',
        })
        return
      }

      const session = response.locals.session as SessionPayload
      const today = new Date()
      const repair = await prisma.reparaciones.create({
        data: {
          ...(input.data.id ? { id: input.data.id } : {}),
          motocicleta_id: motorcycle.id,
          titulo: input.data.tipo,
          fecha_inicio: today,
          costo_mano_obra: input.data.costo,
          usuario_id: session.sub,
        },
        select: {
          id: true,
          titulo: true,
          costo_mano_obra: true,
          created_at: true,
        },
      })
      const total = await prisma.reparaciones.aggregate({
        where: { motocicleta_id: motorcycle.id },
        _sum: { costo_mano_obra: true },
      })

      response.status(201).json({
        item: {
          id: repair.id,
          tipo: repair.titulo,
          costo: repair.costo_mano_obra.toString(),
          fecha: repair.created_at.toISOString(),
        },
        costoTotal: total._sum.costo_mano_obra?.toString() ?? '0.00',
      })
    } catch (error) {
      next(error)
    }
  },
)

const repairRoute = '/motocicletas/:motorcycleId/reparaciones/:repairId'


for (const method of ['put', 'delete'] as const) {
  inventoryRouter[method](repairRoute, async (request, response, next) => {
    const { motorcycleId, repairId } = request.params
    const input = createRepairSchema.safeParse(request.body)
    if (!motorcycleIdSchema.safeParse(motorcycleId).success ||
        !motorcycleIdSchema.safeParse(repairId).success ||
        (method === 'put' && !input.success)) {
      response.status(400).json({ message: 'Datos de reparación inválidos' })
      return
    }
    try {
      const result = await prisma.$transaction(async (tx) => {
        const where = {
          id: repairId, motocicleta_id: motorcycleId,
          motocicletas: { necesita_reparacion: true },
        }
        const repair = method === 'put' && input.success
          ? await tx.reparaciones.update({ where, data: {
              titulo: input.data.tipo, costo_mano_obra: input.data.costo,
            } })
          : await tx.reparaciones.delete({ where })
        const sum = await tx.reparaciones.aggregate({
          where: { motocicleta_id: motorcycleId }, _sum: { costo_mano_obra: true },
        })
        return {
          item: { id: repair.id, tipo: repair.titulo, costo: repair.costo_mano_obra.toFixed(2),
            fecha: repair.created_at.toISOString() },
          costoTotal: sum._sum.costo_mano_obra?.toFixed(2) ?? '0.00',
        }
      })
      response.json(result)
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error) {
        if (error.code === 'P2025') {
          response.status(404).json({ message: 'Reparación no encontrada en esta moto' })
          return
        }
        if (error.code === 'P2003') {
          response.status(409).json({ message: 'La reparación tiene detalles asociados' })
          return
        }
      }
      next(error)
    }
  })
}

inventoryRouter.get('/motocicletas', async (_request, response, next) => {
  try {
    const motorcycles = await prisma.motocicletas.findMany({
      where: { necesita_reparacion: false },
      orderBy: [{ created_at: 'desc' }],
      select: {
        id: true,
        vin: true,
        anio: true,
        color: true,
        kilometraje: true,
        numero_motor: true,
        fecha_compra: true,
        fecha_estimada_ingreso: true,
        fecha_ingreso_pais: true,
        costo_compra: true,
        precio_publicado: true,
        estado: true,
        descripcion_comercial: true,
        observaciones: true,
        visible_catalogo: true,
        created_at: true,
        lineas: {
          select: {
            nombre: true,
            cilindrada: true,
            modelos: {
              select: {
                nombre: true,
                marcas: { select: { nombre: true } },
              },
            },
          },
        },
        fotografias: {
          orderBy: [{ es_principal: 'desc' }, { orden: 'asc' }],
          select: {
            id: true,
            url: true,
            tipo: true,
            descripcion: true,
            es_principal: true,
            orden: true,
          },
        },
      },
    })

    await Promise.all(motorcycles.flatMap(m => m.fotografias.map(async p => { p.url = await photoUrl(p.url) })))
    response.json({
      items: motorcycles.map((motorcycle) => ({
        id: motorcycle.id,
        vin: motorcycle.vin,
        marca: motorcycle.lineas.modelos.marcas.nombre,
        modelo: motorcycle.lineas.modelos.nombre,
        linea: motorcycle.lineas.nombre,
        cilindrada: motorcycle.lineas.cilindrada,
        anio: motorcycle.anio,
        color: motorcycle.color,
        kilometraje: motorcycle.kilometraje,
        numeroMotor: motorcycle.numero_motor,
        fechaCompra: motorcycle.fecha_compra.toISOString(),
        fechaEstimadaIngreso:
          motorcycle.fecha_estimada_ingreso?.toISOString() ?? null,
        fechaIngresoPais: motorcycle.fecha_ingreso_pais?.toISOString() ?? null,
        costoCompra: motorcycle.costo_compra.toString(),
        precioPublicado: motorcycle.precio_publicado?.toString() ?? null,
        estado: motorcycle.estado,
        descripcionComercial: motorcycle.descripcion_comercial,
        observaciones: motorcycle.observaciones,
        visibleCatalogo: motorcycle.visible_catalogo,
        creadoEn: motorcycle.created_at.toISOString(),
        fotografias: motorcycle.fotografias.map((photograph) => ({
          id: photograph.id,
          url: photograph.url,
          tipo: photograph.tipo,
          descripcion: photograph.descripcion,
          esPrincipal: photograph.es_principal,
          orden: photograph.orden,
        })),
      })),
    })
  } catch (error) {
    next(error)
  }
})
