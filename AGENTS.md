# Instrucciones obligatorias del backend

Este repositorio contiene exclusivamente el backend de Marro Import. Solo se
realizarán y subirán los cambios que el propietario solicite expresamente.

## Alcance y tecnologías

- Tecnologías: Node.js, Express, TypeScript, Prisma y PostgreSQL.
- Alojamiento del backend: CloudClusters.
- Base de datos: PostgreSQL alojada en CloudClusters.
- Repositorio remoto: `https://github.com/diegoramm56/marroimportbackend.git`.

## Reglas de cambios

1. No se agregarán funciones, dependencias, integraciones, configuraciones,
   migraciones ni refactorizaciones que el propietario no haya solicitado.
2. Cada commit y push deberá contener solamente los archivos necesarios para
   la solicitud correspondiente.
3. No se incluirán archivos del frontend ni de la aplicación mobile.
4. No se modificará la base de datos ni se ejecutarán migraciones sin una
   solicitud explícita del propietario.
5. No se desplegará ni reiniciará CloudClusters sin una solicitud explícita.

## Archivos prohibidos en Git

Nunca se subirán:

- `.env` o cualquier archivo que contenga credenciales o secretos reales.
- Contraseñas, tokens, claves privadas o cadenas de conexión reales.
- `node_modules/`, `dist/`, `coverage/` o archivos de log.
- Datos exportados de PostgreSQL, respaldos o fotografías privadas.
- Archivos pertenecientes a `frontend/` o `mobile/`.

Los secretos de producción deben existir únicamente como variables de entorno
en CloudClusters. `.env.example` solo puede contener valores de ejemplo.

## Verificación antes de subir cambios

Antes de cada push se debe ejecutar, como mínimo:

```bash
npm ci
npm run typecheck
npm test
npm run build
```

Si cualquiera de estas validaciones falla, no se deben subir los cambios.
