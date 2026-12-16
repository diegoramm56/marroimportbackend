import 'dotenv/config'
import { defineConfig } from 'prisma/config'

const localDatabaseUrl =
  'postgresql://marroimport:marroimport@localhost:5432/marroimport'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? localDatabaseUrl,
  },
})
