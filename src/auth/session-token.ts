import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from '../config/env.js'

export type SessionPayload = {
  sub: string
  rol: string
  iat: number
  exp: number
}

export type SessionToken = {
  token: string
  expiresAt: string
}

const sessionDurationSeconds = 4 * 60 * 60
const encodedHeader = Buffer.from(
  JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
).toString('base64url')

function sign(value: string): string {
  return createHmac('sha256', env.AUTH_TOKEN_SECRET)
    .update(value)
    .digest('base64url')
}

export function createSessionToken(userId: string, rol: string): SessionToken {
  const issuedAt = Math.floor(Date.now() / 1000)
  const payload: SessionPayload = {
    sub: userId,
    rol,
    iat: issuedAt,
    exp: issuedAt + sessionDurationSeconds,
  }
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString(
    'base64url',
  )
  const unsignedToken = `${encodedHeader}.${encodedPayload}`

  return {
    token: `${unsignedToken}.${sign(unsignedToken)}`,
    expiresAt: new Date(payload.exp * 1000).toISOString(),
  }
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null

  const header = parts[0]!
  const payload = parts[1]!
  const signature = parts[2]!
  const unsignedToken = `${header}.${payload}`
  const expectedSignature = Buffer.from(sign(unsignedToken))
  const receivedSignature = Buffer.from(signature)

  if (
    expectedSignature.length !== receivedSignature.length ||
    !timingSafeEqual(expectedSignature, receivedSignature)
  ) {
    return null
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as SessionPayload

    if (
      typeof parsed.sub !== 'string' ||
      typeof parsed.rol !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null
    }

    return parsed
  } catch {
    return null
  }
}
