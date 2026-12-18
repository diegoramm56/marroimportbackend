import type { NextFunction, Request, Response } from 'express'
import { verifySessionToken } from '../auth/session-token.js'

export function requireSession(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  const authorization = request.get('Authorization')
  const [scheme, token] = authorization?.split(' ') ?? []

  const session = token ? verifySessionToken(token) : null

  if (scheme !== 'Bearer' || !session) {
    response.status(401).json({
      error: 'unauthorized',
      message: 'La sesión no es válida o ya venció',
    })
    return
  }

  response.locals.session = session
  next()
}
