import { Router } from 'express'
import { prisma } from '../database/prisma.js'
import { requireSession } from '../middleware/require-session.js'

export const inventoryRouter = Router()

inventoryRouter.use(requireSession)

inventoryRouter.get('/motocicletas', async (_request, response, next) => {
  try {
    const motorcycles = await prisma.motocicletas.findMany({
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
