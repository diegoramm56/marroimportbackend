import { describe, expect, it } from 'vitest'
import { createSessionToken, verifySessionToken } from '../auth/session-token.js'

describe('session tokens', () => {
  it('crea una sesión válida durante cuatro horas', () => {
    const beforeCreation = Date.now()
    const session = createSessionToken('user-id', 'administrador')
    const payload = verifySessionToken(session.token)
    const duration = Date.parse(session.expiresAt) - beforeCreation

    expect(payload).toMatchObject({
      sub: 'user-id',
      rol: 'administrador',
    })
    expect(duration).toBeGreaterThan(4 * 60 * 60 * 1000 - 1_500)
    expect(duration).toBeLessThanOrEqual(4 * 60 * 60 * 1000)
  })

  it('rechaza una sesión alterada', () => {
    const session = createSessionToken('user-id', 'administrador')

    expect(verifySessionToken(`${session.token}alterado`)).toBeNull()
  })
})
