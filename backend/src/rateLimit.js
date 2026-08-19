// Rate limiting básico del endpoint de checkout (POST /api/orders): contador en Redis
// con expiración, por identificador de cliente (IP real, vía X-Forwarded-For de nginx).
//
// Comportamiento ante fallo de Redis: se "abre" el limitador (fail-open) en lugar de
// bloquear todas las peticiones. Es una decisión deliberada para el ejercicio de
// diagnóstico "Redis caído": el checkout sigue funcionando, pero deja de estar protegido
// contra ráfagas de peticiones, algo que debe quedar bien visible en los logs.
const redis = require("./redisClient");
const config = require("./config");

async function check(identifier) {
  const key = `shoplite:ratelimit:checkout:${identifier}`;
  try {
    const client = redis.getClient();
    const count = await client.incr(key);
    if (count === 1) {
      await client.expire(key, config.rateLimit.windowSeconds);
    }
    if (count > config.rateLimit.max) {
      const ttl = await client.ttl(key);
      return { allowed: false, retryAfter: ttl > 0 ? ttl : config.rateLimit.windowSeconds };
    }
    return { allowed: true, restantes: config.rateLimit.max - count };
  } catch (err) {
    console.warn(
      "[rateLimit] Redis no disponible: se permite la petición SIN limitar (modo degradado):",
      err.message
    );
    return { allowed: true, degradado: true };
  }
}

module.exports = { check };
