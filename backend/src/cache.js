// Caché en Redis. Se usa para dos cosas con perfiles de coste muy distintos:
//   * el catálogo completo (GET /api/products): barato de calcular, caro de transmitir.
//   * el resumen por categorías (GET /api/products/resumen): caro de calcular sobre un
//     catálogo grande, barato de transmitir.
// Comparar ambos es uno de los objetivos del ejercicio 1 de la guía de despliegue.
//
// Además, el almacenamiento admite dos modos seleccionables con CACHE_MODO ("objeto" o
// "texto"); ver config.js y el ejercicio 1.
const redis = require("./redisClient");
const config = require("./config");

const CACHE_KEY = "shoplite:cache:productos";
const CACHE_KEY_RESUMEN = "shoplite:cache:resumen";

// Lectura en crudo: devuelve la cadena tal y como está guardada, sin interpretarla.
async function getRaw(clave) {
  try {
    return await redis.getClient().get(clave);
  } catch (err) {
    // Si Redis no responde, tratamos esto como un fallo de caché (MISS), no como un
    // error fatal: el dato se sigue sirviendo desde Postgres (modo degradado).
    console.warn("[cache] no se pudo leer de Redis, se continúa sin caché:", err.message);
    return null;
  }
}

// Escritura en crudo. Respeta CACHE_TTL_SECONDS: con 0 o menos, la caché queda
// desactivada por configuración (ejercicio 1) y esta función no guarda nada.
async function setRaw(clave, texto) {
  if (config.redis.cacheTtlSeconds <= 0) {
    return;
  }
  try {
    await redis.getClient().set(clave, texto, "EX", config.redis.cacheTtlSeconds);
  } catch (err) {
    console.warn("[cache] no se pudo escribir en Redis:", err.message);
  }
}

// --- Helpers del modo "objeto" (los que usaba la versión original) ---
async function getProducts() {
  const raw = await getRaw(CACHE_KEY);
  return raw ? JSON.parse(raw) : null;
}

async function setProducts(productos) {
  await setRaw(CACHE_KEY, JSON.stringify(productos));
}

// Invalida las dos claves a la vez: si cambia el catálogo, el resumen también deja de
// ser válido. La usará, por ejemplo, un panel de administración de stock.
async function invalidate() {
  try {
    await redis.getClient().del(CACHE_KEY, CACHE_KEY_RESUMEN);
  } catch (err) {
    console.warn("[cache] no se pudo invalidar la caché de Redis:", err.message);
  }
}

module.exports = {
  CACHE_KEY,
  CACHE_KEY_RESUMEN,
  getRaw,
  setRaw,
  getProducts,
  setProducts,
  invalidate,
};
