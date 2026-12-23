import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../database/prisma.js'
import { photoUrl } from './photos.js'

export const soldMotorcycleRouter = Router()

soldMotorcycleRouter.get('/motocicletas/:id/detalle-venta', async (request, response, next) => {
  response.set('Cache-Control', 'no-store')
  const id = z.uuid().safeParse(request.params.id)
  if (!id.success) {
    response.status(400).json({ message: 'Identificador de motocicleta inválido' })
    return
  }

  try {
    const motorcycle = await prisma.motocicletas.findFirst({
      where: { id: id.data, estado: 'vendida' },
      select: {
        fecha_compra: true,
        precio_publicado: true,
        ventas: {
          where: { estado: 'completada' },
          take: 1,
          select: {
            costo_compra: true,
            costo_reparaciones: true,
            inversion_total: true,
            precio_venta: true,
            ganancia: true,
            fecha_venta: true,
          },
        },
        reparaciones: {
          orderBy: [{ fecha_inicio: 'asc' }, { created_at: 'asc' }],
          select: {
            id: true,
            titulo: true,
            estado: true,
            fecha_inicio: true,
            fecha_finalizacion: true,
            costo_mano_obra: true,
            detalle_reparacion: {
              orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
              select: {
                id: true,
                cantidad: true,
                precio_unitario: true,
                subtotal: true,
                repuestos: { select: { nombre: true, tipo: true } },
              },
            },
            fotos: { orderBy: [{ creada_en: 'asc' }, { id: 'asc' }], select: { id: true, object_key: true } },
          },
        },
        historial_estados_motocicleta: {
          orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
          select: { id: true, estado_anterior: true, estado_nuevo: true, observaciones: true, created_at: true },
        },
      },
    })
    const sale = motorcycle?.ventas[0]
    if (!motorcycle || !sale) {
      response.status(404).json({ message: 'Esta motocicleta no tiene una venta completada registrada' })
      return
    }

    const investment = sale.inversion_total ?? sale.costo_compra.plus(sale.costo_reparaciones)
    const profit = sale.ganancia ?? sale.precio_venta.minus(investment)
    const repairs = await Promise.all(motorcycle.reparaciones.map(async repair => {
      const parts = repair.detalle_reparacion.map(part => ({
        id: part.id,
        nombre: part.repuestos.nombre,
        tipo: part.repuestos.tipo,
        cantidad: part.cantidad,
        subtotal: (part.subtotal ?? part.precio_unitario.mul(part.cantidad)).toFixed(2),
      }))
      const total = parts.reduce((sum, part) => sum.plus(part.subtotal), repair.costo_mano_obra)
      return {
        id: repair.id,
        titulo: repair.titulo,
        estado: repair.estado,
        fechaInicio: repair.fecha_inicio.toISOString().slice(0, 10),
        fechaFinalizacion: repair.fecha_finalizacion?.toISOString().slice(0, 10) ?? null,
        manoObra: repair.costo_mano_obra.toFixed(2),
        total: total.toFixed(2),
        detalles: parts,
        fotos: await Promise.all(repair.fotos.map(async photo => ({
          id: photo.id,
          url: await photoUrl('r2:' + photo.object_key),
        }))),
      }
    }))

    response.json({ item: {
      fechaCompra: motorcycle.fecha_compra.toISOString().slice(0, 10),
      fechaVenta: sale.fecha_venta.toISOString().slice(0, 10),
      costoCompra: sale.costo_compra.toFixed(2),
      costoReparaciones: sale.costo_reparaciones.toFixed(2),
      inversionTotal: investment.toFixed(2),
      precioPublicado: motorcycle.precio_publicado?.toFixed(2) ?? null,
      precioVentaReal: sale.precio_venta.toFixed(2),
      ganancia: profit.toFixed(2),
      reparaciones: repairs,
      historial: motorcycle.historial_estados_motocicleta.map(event => ({
        id: event.id,
        estadoAnterior: event.estado_anterior,
        estadoNuevo: event.estado_nuevo,
        observaciones: event.observaciones,
        fecha: event.created_at.toISOString(),
      })),
    } })
  } catch (error) {
    next(error)
  }
})
