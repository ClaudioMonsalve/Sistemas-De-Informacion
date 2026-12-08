#!/bin/sh
set -e

if [ -n "$DATABASE_URL" ]; then
  PSQL_URL=$(node -e "const u = new URL(process.env.DATABASE_URL); u.searchParams.delete('schema'); console.log(u.toString());")
  echo "[entrypoint] Verificando conexión a PostgreSQL..."

  ATTEMPTS=0
  until psql "$PSQL_URL" -tAc "SELECT 1;" >/dev/null 2>&1; do
    ATTEMPTS=$((ATTEMPTS + 1))
    if [ "$ATTEMPTS" -ge 15 ]; then
      echo "[entrypoint] Aviso: PostgreSQL no respondió tras 15 intentos. Iniciando NestJS..."
      break
    fi
    sleep 2
  done

  TABLE_EXISTS=$(psql "$PSQL_URL" -tAc "SELECT to_regclass('public.usuarios');" 2>/dev/null || echo "ERROR")
  if [ "$TABLE_EXISTS" = "" ] || [ "$TABLE_EXISTS" = "null" ]; then
    echo "[entrypoint] Base de datos vacía detectada. Ejecutando /app/DB/init.sql..."
    psql "$PSQL_URL" -v ON_ERROR_STOP=1 -f /app/DB/init.sql
    echo "[entrypoint] Esquema y datos semilla cargados correctamente."
  elif [ "$TABLE_EXISTS" = "usuarios" ] || [ "$TABLE_EXISTS" = "public.usuarios" ]; then
    echo "[entrypoint] Base de datos ya inicializada."
  else
    echo "[entrypoint] Verificación devolvió '$TABLE_EXISTS'. Iniciando NestJS..."
  fi
fi

exec node dist/main.js
