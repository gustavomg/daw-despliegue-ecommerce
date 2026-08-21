// Rutas REST de la API de ShopLite: catálogo (con caché), carrito, checkout y consulta
// de pedidos.
const os = require("os");
const express = require("express");
const db = require("./db");
const cache = require("./cache");
const cart = require("./cart");
const queue = require("./queue");
const rateLimit = require("./rateLimit");
const redisClient = require("./redisClient");
const metrics = require("./metrics");

const router = express.Router();

// Sonda de salud usada por el HEALTHCHECK de Docker (ver backend/Dockerfile).
// - Si Postgres no responde: 503 (servicio crítico, sin BD no hay catálogo ni checkout).
// - Si solo falla Redis: 200 pero status "degradado" (caché/carrito/cola/rate-limit
//   afectados, pero el proceso sigue vivo y sirviendo lo que puede).
//
// El campo "instancia" devuelve el nombre de host del contenedor, que Docker fija al
// identificador del propio contenedor. Sirve para el ejercicio de balanceo de carga de UT2:
// al repartir el tráfico entre "backend" y "backend2", este campo va alternando y demuestra
// que el reparto existe de verdad, sin tener que deducirlo de los registros.
router.get("/health", async (req, res) => {
  const estado = {
    status: "ok",
    instancia: os.hostname(),
    bd: "ok",
    redis: "ok",
    timestamp: new Date().toISOString(),
  };

  try {
    await db.comprobarConexion();
  } catch (err) {
    estado.bd = "error";
    estado.bdError = err.message;
  }

  if (!redisClient.isDisponible()) {
    estado.redis = "error";
  }

  if (estado.bd === "error") {
    estado.status = "error";
    return res.status(503).json(estado);
  }
  if (estado.redis === "error") {
    estado.status = "degradado";
  }
  res.status(200).json(estado);
});

// --- Catálogo ---
router.get("/products", async (req, res) => {
  metrics.incProductRequests();

  const cacheados = await cache.getProducts();
  if (cacheados) {
    metrics.incCacheHit();
    res.set("X-Cache", "HIT");
    return res.json({ productos: cacheados });
  }

  metrics.incCacheMiss();
  try {
    const productos = await db.getAllProducts();
    res.set("X-Cache", "MISS");
    // "Fire and forget": no hacemos esperar al cliente a que se escriba en la caché.
    cache.setProducts(productos);
    res.json({ productos });
  } catch (err) {
    console.error("[routes] error consultando el catálogo:", err.message);
    res.status(503).json({ error: "No se pudo consultar el catálogo (¿base de datos caída?)" });
  }
});

// --- Carrito ---
router.post("/cart", async (req, res) => {
  const { productId, cantidad } = req.body || {};
  const token = req.body?.token || cart.nuevoToken();

  if (!productId || cantidad === undefined) {
    return res.status(400).json({ error: "productId y cantidad son obligatorios" });
  }

  try {
    await cart.addItem(token, productId, Number(cantidad));
    const items = await cart.getRaw(token);
    res.json({ token, items });
  } catch (err) {
    console.error("[routes] error actualizando el carrito (¿Redis caído?):", err.message);
    res.status(503).json({ error: "El carrito no está disponible en este momento (Redis no responde)" });
  }
});

router.get("/cart/:token", async (req, res) => {
  try {
    const raw = await cart.getRaw(req.params.token);
    const productos = await db.getAllProducts();
    const detalle = Object.entries(raw)
      .map(([productId, cantidadStr]) => {
        const producto = productos.find((p) => String(p.id) === productId);
        if (!producto) return null;
        const cantidad = Number(cantidadStr);
        return { ...producto, cantidad, subtotal: Number(producto.precio) * cantidad };
      })
      .filter(Boolean);
    const total = detalle.reduce((acc, i) => acc + i.subtotal, 0);
    res.json({ token: req.params.token, items: detalle, total });
  } catch (err) {
    console.error("[routes] error leyendo el carrito (¿Redis caído?):", err.message);
    res.status(503).json({ error: "El carrito no está disponible en este momento (Redis no responde)" });
  }
});

// --- Checkout ---
router.post("/orders", async (req, res) => {
  const { token, usuario } = req.body || {};
  if (!token || !usuario) {
    return res.status(400).json({ error: "token (carrito) y usuario son obligatorios" });
  }

  // Rate limiting por IP real del cliente (nginx añade X-Forwarded-For; ver app.js,
  // "trust proxy"). Si no hay IP disponible, usamos el token del carrito como respaldo.
  const identificador = req.ip || token;
  const limite = await rateLimit.check(identificador);
  if (!limite.allowed) {
    res.set("Retry-After", String(limite.retryAfter));
    return res.status(429).json({
      error: "Demasiadas peticiones de checkout, inténtalo de nuevo más tarde",
      retryAfterSeconds: limite.retryAfter,
    });
  }

  let carritoRaw;
  try {
    carritoRaw = await cart.getRaw(token);
  } catch (err) {
    console.error("[routes] no se pudo leer el carrito para el checkout (¿Redis caído?):", err.message);
    return res.status(503).json({ error: "No se pudo leer el carrito (Redis no responde)" });
  }
  if (!carritoRaw || Object.keys(carritoRaw).length === 0) {
    return res.status(400).json({ error: "El carrito está vacío" });
  }

  try {
    // El pedido se crea y se confirma en Postgres de forma transaccional (estado
    // "pendiente"): esto YA es un pedido válido aunque falle todo lo que viene después.
    const pedido = await db.crearPedido(usuario, carritoRaw);

    try {
      await cart.clear(token);
    } catch (err) {
      console.warn("[routes] no se pudo vaciar el carrito tras el checkout:", err.message);
    }

    try {
      await queue.pushOrder(redisClient.getClient(), pedido.id);
    } catch (err) {
      // El pedido YA está confirmado en base de datos. Si Redis falla justo aquí, el
      // worker no lo recogerá hasta que Redis se recupere y se reintente manualmente
      // (ver ejercicio de diagnóstico "worker/Redis caído" en la guía de despliegue).
      console.error(
        `[routes] no se pudo encolar el pedido #${pedido.id} para el worker (¿Redis caído?):`,
        err.message
      );
    }

    res.status(201).json(pedido);
  } catch (err) {
    console.error("[routes] error creando el pedido:", err.message);
    res.status(400).json({ error: err.message });
  }
});

router.get("/orders/:id", async (req, res) => {
  try {
    const pedido = await db.getOrderWithItems(req.params.id);
    if (!pedido) return res.status(404).json({ error: "Pedido no encontrado" });
    res.json(pedido);
  } catch (err) {
    console.error("[routes] error consultando el pedido:", err.message);
    res.status(503).json({ error: "No se pudo consultar el pedido (¿base de datos caída?)" });
  }
});

module.exports = router;
