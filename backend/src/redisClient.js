// Cliente Redis compartido por caché, carrito, cola de pedidos y rate limiting.
//
// Principio de diseño importante para el ejercicio de diagnóstico "Redis caído": este
// módulo NUNCA debe tumbar el proceso si Redis no está disponible. ioredis, si no se le
// indica lo contrario, reintenta la conexión indefinidamente en segundo plano; nosotros
// solo registramos el estado (disponible/no disponible) para que el resto de la app pueda
// decidir cómo degradar (servir el catálogo sin caché, permitir checkout sin rate limit...).
const Redis = require("ioredis");
const config = require("./config");

let client = null;
let disponible = false;

function getClient() {
  if (!client) {
    client = new Redis(config.redis.url, {
      // No colgar las peticiones HTTP esperando a Redis: si un comando falla, que falle
      // rápido (maxRetriesPerRequest bajo) y que el llamador decida el modo degradado.
      maxRetriesPerRequest: 1,
      retryStrategy(times) {
        return Math.min(times * 500, 5000);
      },
      reconnectOnError: () => true,
      lazyConnect: false,
    });

    client.on("connect", () => {
      disponible = true;
      console.log(`[redis] conectado a ${config.redis.url}`);
    });

    client.on("error", (err) => {
      disponible = false;
      console.warn(
        "[redis] error de conexión (la aplicación sigue funcionando en modo degradado " +
          "sin caché/carrito/cola/rate-limit):",
        err.message
      );
    });

    client.on("close", () => {
      disponible = false;
    });
  }
  return client;
}

function isDisponible() {
  return disponible;
}

module.exports = { getClient, isDisponible };
