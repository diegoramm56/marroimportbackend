import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../database/prisma.js'
import { photoUrl } from './photos.js'

export const catalogRouter = Router()

catalogRouter.get('/motocicletas/:motorcycleId', async (request, response, next) => {
  response.set('Cache-Control', 'no-store')
  const id = z.uuid().safeParse(request.params.motorcycleId)
  if (!id.success) {
    response.status(404).json({ message: 'Esta motocicleta ya no está disponible' })
    return
  }

  try {
    const motorcycle = await prisma.motocicletas.findFirst({
      where: {
        id: id.data,
        visible_catalogo: true,
        necesita_reparacion: false,
        estado: { in: ['disponible', 'ingresada'] },
        precio_publicado: { gt: 0 },
      },
      select: {
        anio: true,
        color: true,
        kilometraje: true,
        precio_publicado: true,
        descripcion_comercial: true,
        lineas: {
          select: {
            nombre: true,
            cilindrada: true,
            modelos: { select: { nombre: true, marcas: { select: { nombre: true } } } },
          },
        },
        fotografias: {
          where: { tipo: 'venta', visible_catalogo: true },
          orderBy: [{ orden: 'asc' }, { created_at: 'asc' }, { id: 'asc' }],
          select: { id: true, url: true },
        },
      },
    })

    if (!motorcycle?.precio_publicado) {
      response.status(404).json({ message: 'Esta motocicleta ya no está disponible' })
      return
    }

    const { lineas: line } = motorcycle
    response.json({
      item: {
        marca: line.modelos.marcas.nombre,
        modelo: line.modelos.nombre,
        linea: line.nombre,
        anio: motorcycle.anio,
        color: motorcycle.color,
        kilometraje: motorcycle.kilometraje,
        cilindrada: line.cilindrada,
        precioVenta: motorcycle.precio_publicado.toFixed(2),
        caracteristicas: motorcycle.descripcion_comercial,
        fotos: await Promise.all(motorcycle.fotografias.map(async photo => ({
          id: photo.id,
          url: await photoUrl(photo.url, 1800),
        }))),
      },
    })
  } catch (error) {
    next(error)
  }
})
