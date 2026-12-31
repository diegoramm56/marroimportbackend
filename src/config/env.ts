import 'dotenv/config'
import { isAbsolute } from 'node:path'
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
  MONTHLY_REPORT_EMAIL_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('Configuración de entorno inválida:', z.prettifyError(parsed.error))
  throw new Error('No se pudo iniciar por una configuración de entorno inválida')
}

export const env = parsed.data

const monthlyEmail = env.MONTHLY_REPORT_EMAIL_ENABLED ? z.object({
  CLOUDFLARE_EMAIL_ACCOUNT_ID: z.string().regex(/^[0-9a-f]{32}$/i),
  CLOUDFLARE_EMAIL_API_TOKEN: z.string().trim().min(1),
  MONTHLY_REPORT_EMAIL_STATE_FILE: z.string().refine(isAbsolute),
}).safeParse(process.env) : undefined

if (monthlyEmail && !monthlyEmail.success) {
  throw new Error('El envío mensual requiere CLOUDFLARE_EMAIL_ACCOUNT_ID, CLOUDFLARE_EMAIL_API_TOKEN y una ruta absoluta en MONTHLY_REPORT_EMAIL_STATE_FILE.')
}

export const monthlyEmailConfig = monthlyEmail?.data
