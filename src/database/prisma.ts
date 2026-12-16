import { PrismaPg } from '@prisma/adapter-pg'
import { env } from '../config/env.js'
import { PrismaClient } from '../generated/prisma/client.js'

const databaseUrl = new URL(env.DATABASE_URL)
const sslMode = databaseUrl.searchParams.get('sslmode')
const usesSsl = sslMode !== null && sslMode !== 'disable'

if (usesSsl) {
  databaseUrl.searchParams.delete('sslmode')
}
const adapterConfig = {
  connectionString: databaseUrl.toString(),
  ...(usesSsl
    ? {
        ssl: {
          rejectUnauthorized: env.DATABASE_SSL_REJECT_UNAUTHORIZED,
        },
      }
    : {}),
}

const adapter = new PrismaPg(adapterConfig)

export const prisma = new PrismaClient({ adapter })

export async function closeDatabase(): Promise<void> {
  await prisma.$disconnect()
}
