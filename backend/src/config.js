// Configuración centralizada leída de variables de entorno (patrón 12-factor: config en
// el entorno, no en el código). Tanto el backend (server.js) como el worker (worker.js)
// importan este mismo módulo.
require("dotenv").config();

function toInt(value, fallback) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}

module.exports = {
  port: toInt(process.env.PORT, 3000),
  nodeEnv: process.env.NODE_ENV || "development",

  // Base de datos PostgreSQL
  db: {
    host: process.env.PGHOST || "localhost",
    port: toInt(process.env.PGPORT, 5432),
    user: process.env.PGUSER || "shoplite",
    password: process.env.PGPASSWORD || "shoplite",
    database: process.env.PGDATABASE || "shoplite",
  },

  // Redis: caché de catálogo + carrito + cola de pedidos + rate limiting
  redis: {
    url: process.env.REDIS_URL || "redis://localhost:6379",
    // TTL de la caché de GET /api/products. Bájalo a 0-5s (o desactívala del todo, ver
    // README/guía de despliegue) para observar el efecto de la caché en los tiempos
    // de respuesta.
    cacheTtlSeconds: toInt(process.env.CACHE_TTL_SECONDS, 30),
    // Modo de almacenamiento de la caché (ver ejercicio 1 de la guía de despliegue):
    //   "objeto" -> se guarda el JSON y en cada acierto se hace JSON.parse; después la
    //               ruta lo vuelve a serializar con res.json. Es la versión ingenua:
    //               correcta, pero deshace y rehace el mismo trabajo en cada petición.
    //   "texto"  -> se guarda la respuesta ya serializada y se envía tal cual. Un acierto
    //               no parsea ni serializa nada.
    // Con respuestas pequeñas la diferencia es inapreciable; con un catálogo grande, no.
    cacheModo: (process.env.CACHE_MODO || "objeto").toLowerCase(),
  },

  cart: {
    ttlSeconds: toInt(process.env.CART_TTL_SECONDS, 3600),
  },

  rateLimit: {
    // Nº máximo de peticiones de checkout permitidas por identificador (IP) dentro
    // de la ventana de tiempo indicada.
    max: toInt(process.env.RATE_LIMIT_MAX, 5),
    windowSeconds: toInt(process.env.RATE_LIMIT_WINDOW_SECONDS, 60),
  },

  worker: {
    // Segundos que el worker espera bloqueado (BRPOP) por un nuevo pedido antes de
    // volver a comprobar si debe seguir en marcha.
    pollTimeoutSeconds: toInt(process.env.WORKER_POLL_TIMEOUT_SECONDS, 5),
    // Reintentos ante fallos al procesar un pedido (p.ej. Postgres caído un instante).
    maxRetries: toInt(process.env.WORKER_MAX_REINTENTOS, 3),
    retryDelayMs: toInt(process.env.WORKER_RETRY_DELAY_MS, 2000),
  },
};
