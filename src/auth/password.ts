import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import bcrypt from 'bcryptjs'

const scryptOptions = { N: 32_768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
const bcryptPrefix = 'bcrypt-v1$'
const scryptPrefix = 'scrypt-v1$'

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 32, scryptOptions, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}

export async function hashPassword(password: string): Promise<string> {
  if (!bcrypt.truncates(password)) return bcryptPrefix + await bcrypt.hash(password, 12)

  // Las contraseñas largas se guardan completas mediante scrypt.
  const salt = randomBytes(16)
  const key = await deriveKey(password, salt)
  return `${scryptPrefix}${salt.toString('base64url')}$${key.toString('base64url')}`
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (storedHash.startsWith(bcryptPrefix)) {
    return !bcrypt.truncates(password) && bcrypt.compare(password, storedHash.slice(bcryptPrefix.length))
  }
  if (!storedHash.startsWith(scryptPrefix)) return bcrypt.compare(password, storedHash)

  const [salt, key] = storedHash.slice(scryptPrefix.length).split('$')
  if (!salt || !key) return false
  const decodedSalt = Buffer.from(salt, 'base64url')
  const expected = Buffer.from(key, 'base64url')
  if (decodedSalt.length !== 16 || expected.length !== 32) return false
  const candidate = await deriveKey(password, decodedSalt)
  return timingSafeEqual(candidate, expected)
}
