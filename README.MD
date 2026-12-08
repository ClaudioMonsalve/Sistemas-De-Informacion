# Sistema de Reporte y Gestión de Incidencias · Municipalidad de Coquimbo (RIMC)

Aplicación web full-stack en producción para la **Dirección de Aseo y Ornato de la Ilustre Municipalidad de Coquimbo**, construida con **NestJS + Prisma ORM + PostgreSQL 16 + Multer + JWT** y frontend responsive.

---

## Despliegue en la Nube (Frontend en Vercel + Backend y PostgreSQL en Render)

### Paso 1: Backend NestJS + PostgreSQL en Render (Blueprint automático)
1. Entra a [render.com](https://render.com) → **New +** → **Blueprint**.
2. Conecta tu repositorio `ClaudioMonsalve/Sistemas-De-Informacion` (detectará automáticamente `render.yaml`).
3. Haz clic en **Apply**. Render creará:
   - Base de datos PostgreSQL (`coquimbo-db`).
   - Servicio Docker (`coquimbo-api`) con `DATABASE_URL` y `JWT_SECRET` configurados automáticamente.
   - Al arrancar por primera vez, `docker-entrypoint.sh` carga automáticamente `DB/init.sql` (esquema + 7 usuarios + 100 incidencias + 42 órdenes).
4. Copia la URL pública generada (ej.: `https://coquimbo-api.onrender.com`) y verifica `https://coquimbo-api.onrender.com/health`.

### Paso 2: Frontend en Vercel
1. Entra a [vercel.com](https://vercel.com) → importa el repositorio `ClaudioMonsalve/Sistemas-De-Informacion`.
2. Vercel leerá automáticamente `vercel.json` (`buildCommand: node scripts/build-vercel.mjs`, `outputDirectory: public`).
3. En **Settings → Environment Variables**, agrega:
   - `API_URL` = `https://coquimbo-api.onrender.com` *(sin slash final)*.
4. Haz clic en **Deploy** (o **Redeploy** si ya estaba importado).

---

## Despliegue Local / VPS (Docker Compose)

1. Copia el archivo de variables de entorno (opcional, trae valores por defecto listos):
   ```bash
   cp .env.example .env
   ```

2. Construye y levanta toda la plataforma (PostgreSQL + Backend NestJS + Frontend + volumen persistente de fotografías):
   ```bash
   docker compose up -d --build
   ```

3. Abre en tu navegador:
   - **Portal Ciudadano (público):** `http://localhost:3000/`
   - **Back-Office (Analista / Coordinador):** `http://localhost:3000/panel`
   - **Cuadrillas en Terreno:** `http://localhost:3000/cuadrilla`
   - **Healthcheck:** `http://localhost:3000/health`

*(Para detener: `docker compose down`. Los datos de PostgreSQL y las fotos subidas en `uploads_data` se conservan entre reinicios.)*

---

## Ejecución en Desarrollo Local

```bash
# 1. Levantar solo PostgreSQL
docker compose up -d postgres_db

# 2. Instalar dependencias y generar cliente Prisma
npm install --prefix backend
npx --prefix backend prisma generate

# 3. Iniciar NestJS (sirve API + frontend en http://localhost:3000)
npm run start:dev --prefix backend
```

---

## Cuentas Institucionales Iniciales (PostgreSQL)

Contraseña para todas las cuentas de prueba: `Coquimbo2026!`

| Rol BPMN | Correo | Ruta automática |
| :--- | :--- | :--- |
| `analista_infraestructura` | `analista@coquimbo.cl` | `/panel` |
| `coordinador_obras` | `coordinador@coquimbo.cl` | `/panel` |
| `cuadrilla` (`ASEO-01`) | `aseo01@coquimbo.cl` | `/cuadrilla` |
| `cuadrilla` (`ALUM-01`) | `alum01@coquimbo.cl` | `/cuadrilla` |
| `cuadrilla` (`PARQ-01`) | `parq01@coquimbo.cl` | `/cuadrilla` |
| `cuadrilla` (`OPER-02`) | `oper02@coquimbo.cl` | `/cuadrilla` |

---

## Estructura del Proyecto

```text
Sistemas-De-Informacion/
├── vercel.json              # Build estático + rewrites SPA (/panel, /cuadrilla) para Vercel
├── render.yaml              # Blueprint 1-clic (PostgreSQL + Backend Docker) para Render
├── scripts/build-vercel.mjs # Genera public/ con index.html, app.js y config.js (API_URL)
├── docker-entrypoint.sh     # Auto-inicializa DB/init.sql si PostgreSQL arranca vacío
├── Dockerfile               # Build multi-stage NestJS + Prisma + PostgreSQL client
├── docker-compose.yml       # Orquestación local/VPS (Postgres + App + volumen uploads)
├── .env.example             # Variables de entorno para deploy
├── index.html               # Frontend responsive de producción
├── app.js                   # Lógica cliente, rutas limpias y consumo API JWT/FormData
├── DB/
│   ├── docker-compose.yml   # Compose solo BD (desarrollo)
│   └── init.sql             # Esquema de 5 tablas + 100 incidencias + usuarios bcrypt
└── backend/                 # API REST NestJS + Prisma + JWT + Multer
```
