# Marro Import Backend

API privada de Marro Import construida con Node.js, Express, TypeScript, Prisma
y PostgreSQL.

## Requisitos

- Node.js 22.12 o superior.
- npm 10 o superior.
- PostgreSQL accesible mediante `DATABASE_URL`.

## Configuración local

```bash
cp .env.example .env
npm ci
npm run dev
```

La API queda disponible por defecto en `http://localhost:3000/api`.

## Validación

```bash
npm run typecheck
npm test
npm run build
```

## Producción

```bash
npm ci
npm run build
npm start
```

Los secretos de producción deben configurarse directamente en CloudClusters y
nunca deben guardarse en GitHub.
