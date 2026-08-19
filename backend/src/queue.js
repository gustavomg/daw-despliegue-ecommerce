// Cola de pedidos pendientes, implementada como una lista de Redis (LPUSH/BRPOP).
//
// Se eligió una lista simple (en vez de un Redis Stream) por sencillez didáctica: es
// suficiente para el caso de uso (un backend produce, un worker consume) y su
// comportamiento con BRPOP es fácil de explicar y de depurar en el aula. Un Stream
// aportaría "consumer groups", reintentos con ACK explícito y varios lectores
// independientes; queda apuntado como posible reto de extensión (ver documentación).
const config = require("./config");

const QUEUE_KEY = "shoplite:cola:pedidos";

// Encola un pedido recién creado para que el worker lo procese de forma asíncrona.
async function pushOrder(redisClient, orderId) {
  await redisClient.lpush(QUEUE_KEY, String(orderId));
}

// Solo la usa el worker, con una conexión Redis DEDICADA (ver worker.js): BRPOP bloquea
// la conexión mientras espera, así que no se puede compartir con otros comandos (por
// ejemplo, los del backend leyendo/escribiendo caché al mismo tiempo).
async function popOrderBlocking(blockingClient, timeoutSeconds) {
  const result = await blockingClient.brpop(QUEUE_KEY, timeoutSeconds);
  if (!result) return null; // timeout cumplido sin pedidos nuevos en la cola
  return result[1]; // result = [nombreClave, valor]
}

module.exports = { QUEUE_KEY, pushOrder, popOrderBlocking, pollTimeoutSeconds: config.worker.pollTimeoutSeconds };
