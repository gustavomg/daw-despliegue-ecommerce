# Imagen única para los servicios "backend" y "worker" de ShopLite: ambos comparten
# exactamente el mismo código fuente y las mismas dependencias (routes.js, db.js,
# redisClient.js...). En vez de mantener dos Dockerfiles casi idénticos, docker-compose.yml
# construye esta misma imagen dos veces y decide el proceso a ejecutar con "command":
#   - backend -> ["node", "src/server.js"]  (API HTTP)
#   - worker  -> ["node", "src/worker.js"]  (consumidor de la cola de pedidos, sin HTTP)
# Ver README.md, sección "Decisiones de construcción", para la justificación completa.

# --- Etapa 1: instalación de dependencias de producción ---
# Etapa separada para aprovechar la caché de capas de Docker: si solo cambia el código
# fuente (no package.json), esta etapa no se vuelve a ejecutar.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# --- Etapa 2: imagen final de ejecución ---
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

# Usuario sin privilegios: nunca ejecutar la app como root en producción.
RUN addgroup -S shoplite && adduser -S shoplite -G shoplite

COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY sql ./sql

USER shoplite

EXPOSE 3000

# Este HEALTHCHECK solo tiene sentido para el proceso "backend" (expone HTTP en /api/health).
# El servicio "worker" no escucha ningún puerto: docker-compose.yml deshabilita este
# healthcheck para él explícitamente (healthcheck.disable: true) en lugar de fallar
# permanentemente por un fetch a un puerto que nadie atiende.
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/server.js"]
