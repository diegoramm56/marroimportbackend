import 'dotenv/config'
import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().max(65_535).default(3000),
  DATABASE_URL: z
    .string()
    .default('postgresql://marroimport:marroimport@localhost:5432/marroimport'),
  DATABASE_SSL_REJECT_UNAUTHORIZED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  AUTH_TOKEN_SECRET: z.string().min(64),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('Configuración de entorno inválida:', z.prettifyError(parsed.error))
  throw new Error('No se pudo iniciar por una configuración de entorno inválida')
}

export const env = parsed.data
