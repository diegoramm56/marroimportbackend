import type { ErrorRequestHandler, RequestHandler } from 'express'

export const notFoundHandler: RequestHandler = (_request, response) => {
  response.status(404).json({
    error: 'not_found',
    message: 'La ruta solicitada no existe',
  })
}
export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _request,
  response,
  _next,
) => {
  console.error(error)
  response.status(500).json({
    error: 'internal_server_error',
    message: 'Ocurrió un error inesperado',
  })
}
