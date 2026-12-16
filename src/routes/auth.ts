import bcrypt from 'bcryptjs'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { createSessionToken } from '../auth/session-token.js'
import { prisma } from '../database/prisma.js'

const loginSchema = z.object({
  usuario: z.string().trim().min(1).max(150),
  password: z.string().min(1).max(200),
})

const dummyPasswordHash =
  '$2b$12$aaAkFlrs7ZejT6pFtX25I.5F/FkGcFmmiAODNKXOMiOsqfDWEBcSi'

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: (_request, response) => {
    response.status(429).json({
      error: 'too_many_attempts',
      message: 'Demasiados intentos. Espera unos minutos e intenta nuevamente',
    })
  },
})

export const authRouter = Router()

authRouter.post('/login', loginLimiter, async (request, response, next) => {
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

    const passwordMatches = await bcrypt.compare(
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
