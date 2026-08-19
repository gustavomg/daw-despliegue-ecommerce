// Carrito de la compra: se guarda en Redis como un hash por token de cliente
// (shoplite:carrito:<token> -> { productId: cantidad }). El frontend genera el token
// (crypto.randomUUID()) la primera vez y lo guarda en localStorage.
//
// A diferencia de la caché de catálogo, el carrito NO es un dato "de usar y tirar": si
// Redis no está disponible el carrito deja de funcionar (se responde 503, ver routes.js).
// Esto es intencionado y forma parte del ejercicio de diagnóstico "Redis caído": el
// catálogo se degrada con elegancia, pero el carrito/checkout notan claramente el fallo.
const crypto = require("crypto");
const redis = require("./redisClient");
const config = require("./config");

function nuevoToken() {
  return crypto.randomUUID();
}

function cartKey(token) {
  return `shoplite:carrito:${token}`;
}

async function addItem(token, productId, cantidad) {
  const client = redis.getClient();
  const key = cartKey(token);
  if (cantidad <= 0) {
    await client.hdel(key, String(productId));
  } else {
    await client.hset(key, String(productId), String(cantidad));
  }
  await client.expire(key, config.cart.ttlSeconds);
}

// Devuelve el carrito "en bruto": { [productId]: cantidad }
async function getRaw(token) {
  return redis.getClient().hgetall(cartKey(token));
}

async function clear(token) {
  await redis.getClient().del(cartKey(token));
}

module.exports = { nuevoToken, addItem, getRaw, clear };
