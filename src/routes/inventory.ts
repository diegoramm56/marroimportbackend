import { Router } from 'express'
import { photoUrl, photosRouter } from './photos.js'
import { soldMotorcycleRouter } from './sold-motorcycle.js'
import { z } from 'zod'
import type { SessionPayload } from '../auth/session-token.js'
import { prisma } from '../database/prisma.js'
import type { Prisma } from '../generated/prisma/client.js'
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
const finishRepairSchema = z.object({
  fotoIds: z.array(z.string().uuid()).max(10).default([]),
}).default({ fotoIds: [] })

const salePriceSchema = z.string().trim().regex(/^\d{1,12}(?:\.\d{1,2})?$/).refine(value => Number(value) > 0)
const saleDetailsSchema = z.object({
  precioVenta: salePriceSchema,
  caracteristicas: z.string().trim().toUpperCase().min(1).max(4000),
})
const putOnSaleSchema = saleDetailsSchema.extend({
  fotoIds: z.array(z.string().uuid()).max(10),
})
const editSaleSchema = saleDetailsSchema.partial().strict()
  .refine(input => input.precioVenta !== undefined || input.caracteristicas !== undefined)
const saleStates = ['disponible', 'ingresada']
const closeSaleSchema = z.object({
  precioVenta: salePriceSchema,
  fechaVenta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isValidDate).optional(),
})
const saleDateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Guatemala', dateStyle: 'short' })

function lockMotorcycle(transaction: Prisma.TransactionClient, id: string) {
  return transaction.$queryRaw<{ id: string; necesita_reparacion: boolean; estado: string }[]>`
    SELECT id, necesita_reparacion, estado FROM motocicletas WHERE id = ${id}::uuid FOR UPDATE
  `
}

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
inventoryRouter.use(soldMotorcycleRouter)

inventoryRouter.get('/sincronizacion', (_request, response) => {
  response.json({
    version: 1, finalizarReparacion: true, ponerEnVenta: true,
    editarVenta: true, registrarVenta: true, detalleVenta: true,
  })
})

inventoryRouter.post('/motocicletas/:motorcycleId/registrar-venta', async (request, response, next) => {
  const id = motorcycleIdSchema.safeParse(request.params.motorcycleId)
  const input = closeSaleSchema.safeParse(request.body)
  if (!id.success || !input.success) {
    response.status(400).json({ message: 'Ingresa un monto de venta mayor a Q0 con hasta dos decimales' })
    return
  }

  const today = saleDateFormat.format(new Date())
  const day = input.data.fechaVenta ?? today
  if (day > today) {
    response.status(400).json({ message: 'La fecha de venta no puede estar en el futuro' })
    return
  }
  const fechaVenta = new Date(`${day}T00:00:00.000Z`)
  const session = response.locals.session as SessionPayload

  try {
    const result = await prisma.$transaction(async transaction => {
      const [motorcycle] = await lockMotorcycle(transaction, id.data)
      if (!motorcycle) return { status: 404, message: 'La motocicleta no existe' } as const

      const saleSelect = { precio_venta: true, fecha_venta: true } as const
      const existing = await transaction.ventas.findFirst({
        where: { motocicleta_id: id.data, estado: 'completada' },
        select: saleSelect,
      })
      if (existing) {
        return existing.precio_venta.equals(input.data.precioVenta)
          ? { status: 200, sale: existing } as const
          : { status: 409, message: 'La motocicleta ya tiene una venta registrada por otro monto' } as const
      }

      const listing = await transaction.motocicletas.findUniqueOrThrow({
        where: { id: id.data },
        select: { costo_compra: true, precio_publicado: true, visible_catalogo: true, fecha_compra: true },
      })
      if (motorcycle.necesita_reparacion || (!saleStates.includes(motorcycle.estado) && motorcycle.estado !== 'reservada') ||
          !listing.visible_catalogo || !listing.precio_publicado?.gt(0)) {
        return { status: 409, message: 'La motocicleta debe estar en venta para registrar su venta' } as const
      }
      if (fechaVenta < listing.fecha_compra) {
        return { status: 409, message: 'La fecha de venta es anterior a la compra registrada' } as const
      }
      const pendingRepair = await transaction.reparaciones.findFirst({
        where: { motocicleta_id: id.data, estado: { in: ['pendiente', 'en_proceso'] } },
        select: { id: true },
      })
      if (pendingRepair) {
        return { status: 409, message: 'La motocicleta tiene reparaciones pendientes' } as const
      }

      const sale = await transaction.ventas.create({
        data: {
          motocicleta_id: id.data,
          precio_venta: input.data.precioVenta,
          fecha_venta: fechaVenta,
          costo_compra: listing.costo_compra,
          usuario_id: session.sub,
        },
        select: saleSelect,
      })
      return { status: 201, sale } as const
    })
    if (result.status !== 200 && result.status !== 201) {
      response.status(result.status).json({ message: result.message })
      return
    }
    response.status(result.status).json({ item: {
      id: id.data,
      estado: 'vendida',
      visibleCatalogo: false,
      precioVentaReal: result.sale.precio_venta.toFixed(2),
      fechaVenta: result.sale.fecha_venta.toISOString().slice(0, 10),
    } })
  } catch (error) {
    next(error)
  }
})

inventoryRouter.post('/motocicletas/:motorcycleId/editar-venta', async (request, response, next) => {
  const id = motorcycleIdSchema.safeParse(request.params.motorcycleId)
  const input = editSaleSchema.safeParse(request.body)
  if (!id.success || !input.success) {
    response.status(400).json({ message: 'Indica un precio mayor a Q0 o características válidas para guardar los cambios' })
    return
  }

  const { precioVenta, caracteristicas } = input.data
  try {
    const [item] = await prisma.motocicletas.updateManyAndReturn({
      where: {
        id: id.data,
        visible_catalogo: true,
        necesita_reparacion: false,
        precio_publicado: { gt: 0 },
        estado: { in: saleStates },
      },
      data: {
        ...(precioVenta === undefined ? {} : { precio_publicado: precioVenta }),
        ...(caracteristicas === undefined ? {} : { descripcion_comercial: caracteristicas }),
      },
      select: { id: true, precio_publicado: true, descripcion_comercial: true },
    })
    if (!item) {
      response.status(409).json({ message: 'La motocicleta ya no está en venta' })
      return
    }
    response.json({ item: {
      id: item.id,
      precioPublicado: item.precio_publicado?.toFixed(2),
      descripcionComercial: item.descripcion_comercial,
    } })
  } catch (error) {
    next(error)
  }
})

inventoryRouter.post('/motocicletas/:motorcycleId/poner-en-venta', async (request, response, next) => {
  const motorcycleId = motorcycleIdSchema.safeParse(request.params.motorcycleId)
  const input = putOnSaleSchema.safeParse(request.body)
  if (!motorcycleId.success || !input.success) {
    response.status(400).json({ message: 'Indica un precio de venta mayor a Q0 y las características de la moto' })
    return
  }

  const id = motorcycleId.data
  const { precioVenta, caracteristicas } = input.data
  const fotoIds = [...new Set(input.data.fotoIds)]
  try {
    const result = await prisma.$transaction(async transaction => {
      const [motorcycle] = await lockMotorcycle(transaction, id)
      if (!motorcycle) return { status: 404, message: 'La motocicleta no existe' } as const
      if (motorcycle.necesita_reparacion || !saleStates.includes(motorcycle.estado)) {
        return { status: 409, message: 'La motocicleta debe estar disponible en el inventario para ponerla en venta' } as const
      }

      if (fotoIds.length > 0) {
        const count = await transaction.fotografias.count({
          where: { id: { in: fotoIds }, motocicleta_id: id, tipo: 'venta' },
        })
        if (count !== fotoIds.length) {
          return { status: 409, message: 'Selecciona únicamente fotos de venta guardadas para esta motocicleta' } as const
        }
      }
      await transaction.fotografias.updateMany({
        where: { motocicleta_id: id, tipo: 'venta', visible_catalogo: true, id: { notIn: fotoIds } },
        data: { visible_catalogo: false },
      })
      if (fotoIds.length > 0) {
        await transaction.fotografias.updateMany({
          where: { motocicleta_id: id, tipo: 'venta', id: { in: fotoIds } },
          data: { visible_catalogo: true },
        })
      }
      const listed = await transaction.motocicletas.update({
        where: { id },
        data: { precio_publicado: precioVenta, descripcion_comercial: caracteristicas, visible_catalogo: true },
        select: { id: true, precio_publicado: true, descripcion_comercial: true },
      })
      return {
        status: 200,
        item: {
          id: listed.id,
          precioPublicado: listed.precio_publicado?.toFixed(2),
          descripcionComercial: listed.descripcion_comercial,
          visibleCatalogo: true,
        },
      } as const
    })
    if (result.status !== 200) {
      response.status(result.status).json({ message: result.message })
      return
    }
    response.json({ item: result.item })
  } catch (error) {
    next(error)
  }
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
          estado: necesitaReparacion ? 'en_reparacion' : 'disponible',
          necesita_reparacion: necesitaReparacion,
          creado_por: session.sub,
        },
        select: {
          id: true,
          vin: true,
          anio: true,
          fecha_compra: true,
          costo_compra: true,
          estado: true,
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
        estado: created.estado,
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
        where: { id: motorcycleId.data },
        select: { id: true },
      })

      if (!motorcycle) {
        response.status(404).json({
          error: 'motorcycle_not_found',
          message: 'La motocicleta no existe',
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
      const session = response.locals.session as SessionPayload
      const { tipo, costo, id } = input.data
      const result = await prisma.$transaction(async transaction => {
        const [motorcycle] = await lockMotorcycle(transaction, motorcycleId.data)
        if (!motorcycle?.necesita_reparacion) return null
        const repair = await transaction.reparaciones.create({
          data: {
            ...(id ? { id } : {}),
            motocicleta_id: motorcycle.id,
            titulo: tipo,
            fecha_inicio: new Date(),
            costo_mano_obra: costo,
            usuario_id: session.sub,
          },
          select: {
            id: true,
            titulo: true,
            costo_mano_obra: true,
            created_at: true,
          },
        })
        const total = await transaction.reparaciones.aggregate({
          where: { motocicleta_id: motorcycle.id },
          _sum: { costo_mano_obra: true },
        })
        return {
          item: {
            id: repair.id,
            tipo: repair.titulo,
            costo: repair.costo_mano_obra.toString(),
            fecha: repair.created_at.toISOString(),
          },
          costoTotal: total._sum.costo_mano_obra?.toString() ?? '0.00',
        }
      })

      if (!result) {
        response.status(404).json({
          error: 'motorcycle_not_found',
          message: 'La motocicleta no está disponible en el módulo de reparación',
        })
        return
      }

      response.status(201).json(result)
    } catch (error) {
      next(error)
    }
  },
)

const repairRoute = '/motocicletas/:motorcycleId/reparaciones/:repairId'

inventoryRouter.post('/motocicletas/:motorcycleId/finalizar-reparacion', async (request, response, next) => {
  const motorcycleId = motorcycleIdSchema.safeParse(request.params.motorcycleId)
  const input = finishRepairSchema.safeParse(request.body)
  if (!motorcycleId.success || !input.success) {
    response.status(400).json({ message: 'Datos de finalización inválidos' })
    return
  }

  const id = motorcycleId.data
  const fotoIds = [...new Set(input.data.fotoIds)]
  const session = response.locals.session as SessionPayload
  try {
    const result = await prisma.$transaction(async (transaction) => {
      const [motorcycle] = await lockMotorcycle(transaction, id)
      if (!motorcycle) return { status: 404, message: 'La motocicleta no existe' } as const
      if (motorcycle.necesita_reparacion && motorcycle.estado === 'vendida') {
        return { status: 409, message: 'La motocicleta ya fue vendida' } as const
      }

      if (fotoIds.length > 0) {
        const photos = await transaction.fotografias.count({
          where: { id: { in: fotoIds }, motocicleta_id: id, tipo: 'resultado_final' },
        })
        if (photos !== fotoIds.length) {
          return { status: 409, message: 'Aún faltan fotos finales por guardar' } as const
        }
      }

      if (motorcycle.necesita_reparacion) {
        await transaction.$executeRaw`
          UPDATE reparaciones
          SET estado = 'finalizada',
              fecha_finalizacion = GREATEST(fecha_inicio, CURRENT_DATE)
          WHERE motocicleta_id = ${id}::uuid AND estado IN ('pendiente', 'en_proceso')
        `
        if (motorcycle.estado === 'en_reparacion') {
          await transaction.$executeRaw`
            SELECT fn_cambiar_estado_moto(${id}::uuid, 'disponible', ${session.sub}::uuid, 'Reparación finalizada')
          `
        }
        await transaction.motocicletas.update({
          where: { id },
          data: { necesita_reparacion: false },
          select: { id: true },
        })
      }
      const costs = await transaction.vw_costos_motocicletas.findFirstOrThrow({
        where: { motocicleta_id: id },
      })
      return {
        status: 200,
        item: {
          id,
          costoCompra: costs.costo_compra?.toFixed(2) ?? '0.00',
          costoReparaciones: costs.costo_reparaciones?.toFixed(2) ?? '0.00',
          inversionTotal: costs.inversion_total?.toFixed(2) ?? '0.00',
        },
      } as const
    })
    if (result.status !== 200) {
      response.status(result.status).json({ message: result.message })
      return
    }
    response.json({ item: result.item })
  } catch (error) {
    next(error)
  }
})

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
        const [motorcycle] = await lockMotorcycle(tx, motorcycleId)
        if (!motorcycle?.necesita_reparacion) return null
        const where = {
          id: repairId, motocicleta_id: motorcycleId,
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
      if (!result) {
        response.status(404).json({ message: 'La motocicleta no está disponible en el módulo de reparación' })
        return
      }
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
        ventas: {
          where: { estado: 'completada' },
          take: 1,
          select: { precio_venta: true, fecha_venta: true },
        },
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

    const costs = motorcycles.length > 0 ? await prisma.vw_costos_motocicletas.findMany({
      where: { motocicleta_id: { in: motorcycles.map(motorcycle => motorcycle.id) } },
      select: { motocicleta_id: true, costo_reparaciones: true, inversion_total: true },
    }) : []
    const costsById = new Map(costs.map(cost => [cost.motocicleta_id, cost]))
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
        costoReparaciones: costsById.get(motorcycle.id)?.costo_reparaciones?.toFixed(2) ?? '0.00',
        inversionTotal: costsById.get(motorcycle.id)?.inversion_total?.toFixed(2) ?? motorcycle.costo_compra.toString(),
        precioPublicado: motorcycle.precio_publicado?.toString() ?? null,
        precioVentaReal: motorcycle.ventas?.[0]?.precio_venta.toFixed(2) ?? null,
        fechaVenta: motorcycle.ventas?.[0]?.fecha_venta.toISOString().slice(0, 10) ?? null,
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
