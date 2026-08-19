// Métricas básicas en texto plano, expuestas en GET /metrics (fuera de /api, igual que en
// el proyecto de referencia). No se usa un formato estricto de Prometheus ni la librería
// prom-client: es un texto simple pensado para leerse con "curl" en clase y para poder
// calcular a mano el ratio de aciertos de caché.
const db = require("./db");
const config = require("./config");

let cacheHits = 0;
let cacheMisses = 0;
let productRequests = 0;
let resumenHits = 0;
let resumenMisses = 0;
let resumenRequests = 0;

function incCacheHit() {
  cacheHits++;
}
function incCacheMiss() {
  cacheMisses++;
}
function incProductRequests() {
  productRequests++;
}
function incResumenHit() {
  resumenHits++;
}
function incResumenMiss() {
  resumenMisses++;
}
function incResumenRequests() {
  resumenRequests++;
}

async function renderMetrics() {
  let pedidosPorEstado = {};
  let totalPedidos = 0;
  try {
    const rows = await db.contarPedidosPorEstado();
    rows.forEach((r) => {
      pedidosPorEstado[r.estado] = parseInt(r.n, 10);
      totalPedidos += parseInt(r.n, 10);
    });
  } catch (err) {
    console.warn("[metrics] no se pudo consultar el número de pedidos en la base de datos:", err.message);
  }

  const totalCache = cacheHits + cacheMisses;
  const hitRate = totalCache > 0 ? ((cacheHits / totalCache) * 100).toFixed(1) : "0.0";

  const totalResumen = resumenHits + resumenMisses;
  const hitRateResumen =
    totalResumen > 0 ? ((resumenHits / totalResumen) * 100).toFixed(1) : "0.0";

  const lineas = [
    "# ShopLite - métricas básicas (texto plano, no es formato Prometheus estricto)",
    `shoplite_products_requests_total ${productRequests}`,
    `shoplite_cache_hits_total ${cacheHits}`,
    `shoplite_cache_misses_total ${cacheMisses}`,
    `shoplite_cache_hit_rate_percent ${hitRate}`,
    `shoplite_cache_ttl_seconds ${config.redis.cacheTtlSeconds}`,
    `shoplite_cache_modo{modo="${config.redis.cacheModo}"} 1`,
    `shoplite_resumen_requests_total ${resumenRequests}`,
    `shoplite_resumen_cache_hits_total ${resumenHits}`,
    `shoplite_resumen_cache_misses_total ${resumenMisses}`,
    `shoplite_resumen_cache_hit_rate_percent ${hitRateResumen}`,
    `shoplite_orders_total ${totalPedidos}`,
  ];
  Object.entries(pedidosPorEstado).forEach(([estado, n]) => {
    lineas.push(`shoplite_orders_por_estado{estado="${estado}"} ${n}`);
  });

  return lineas.join("\n") + "\n";
}

module.exports = {
  incCacheHit,
  incCacheMiss,
  incProductRequests,
  incResumenHit,
  incResumenMiss,
  incResumenRequests,
  renderMetrics,
};
