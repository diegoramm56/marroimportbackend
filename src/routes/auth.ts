import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { hashPassword, verifyPassword } from '../auth/password.js'
import { createSessionToken, type SessionPayload } from '../auth/session-token.js'
import { prisma } from '../database/prisma.js'
import { requireSession } from '../middleware/require-session.js'

const loginSchema = z.object({
  usuario: z.string().trim().min(1).max(150),
  password: z.string().min(1),
})

const passwordChangeSchema = z.object({
  password: z.string().regex(/.{6}/su, 'La contraseña debe tener al menos 6 caracteres.'),
  confirmation: z.string(),
}).refine(input => input.password === input.confirmation, { message: 'Las contraseñas no coinciden.' })

const passwordChangeLimit = rateLimit({
  windowMs: 60_000,
  limit: 5,
  keyGenerator: (_request, response) => (response.locals.session as SessionPayload).sub,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'too_many_requests', message: 'Espera un minuto antes de intentar nuevamente.' },
})

const dummyPasswordHash =
  '$2b$12$aaAkFlrs7ZejT6pFtX25I.5F/FkGcFmmiAODNKXOMiOsqfDWEBcSi'

export const authRouter = Router()

authRouter.post('/login', async (request, response, next) => {
  const credentials = loginSchema.safeParse(request.body)

  if (!credentials.success) {
    response.status(400).json({
      error: 'invalid_request',
      message: 'Ingresa el usuario y la contraseña',
    })
    return
  }

  const { usuario, password } = credentials.data

  try {
    const user = await prisma.usuarios.findFirst({
      where: {
        email: {
          equals: usuario,
          mode: 'insensitive',
        },
        activo: true,
      },
      select: {
        id: true,
        nombres: true,
        apellidos: true,
        email: true,
        password_hash: true,
        rol: true,
      },
    })

    const passwordMatches = await verifyPassword(
      password,
      user?.password_hash ?? dummyPasswordHash,
    )

    if (!user || !passwordMatches) {
      response.status(401).json({
        error: 'invalid_credentials',
        message: 'Usuario o contraseña incorrectos',
      })
      return
    }

    const authenticatedUser = await prisma.usuarios.update({
      where: { id: user.id },
      data: { ultimo_acceso: new Date() },
      select: {
        id: true,
        nombres: true,
        apellidos: true,
        email: true,
        rol: true,
      },
    })

    response.json({
      user: authenticatedUser,
      session: createSessionToken(authenticatedUser.id, authenticatedUser.rol),
    })
  } catch (error) {
    next(error)
  }
})

authRouter.post('/contrasena', requireSession, passwordChangeLimit, async (request, response, next) => {
  const input = passwordChangeSchema.safeParse(request.body)
  if (!input.success) {
    response.status(400).json({
      error: 'invalid_request',
      message: input.error.issues.some(issue => issue.code === 'invalid_type')
        ? 'Ingresa y confirma la nueva contraseña.' : input.error.issues[0]?.message,
    })
    return
  }

  const session = response.locals.session as SessionPayload
  try {
    const result = await prisma.usuarios.updateMany({
      where: { id: session.sub, activo: true },
      data: { password_hash: await hashPassword(input.data.password) },
    })
    if (result.count !== 1) {
      response.status(401).json({ error: 'unauthorized', message: 'La sesión no es válida. Vuelve a iniciar sesión.' })
      return
    }

    response.set('Cache-Control', 'no-store').status(204).end()
  } catch (error) {
    next(error)
  }
})
