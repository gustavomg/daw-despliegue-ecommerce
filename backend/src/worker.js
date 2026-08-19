// Punto de entrada del servicio "worker": consume la cola de pedidos pendientes de Redis,
// simula el envío del email de confirmación y marca el pedido como "confirmado" en
// PostgreSQL. Es la pieza clave del ejercicio de diagnóstico "worker caído": si este
// proceso no está en marcha, los pedidos se quedan en estado "pendiente" indefinidamente
// (ver documentación).
const config = require("./config");
const db = require("./db");
const redisClient = require("./redisClient");
const queue = require("./queue");

let running = true;

// Simulación del envío del email de confirmación: log detallado en vez de una
// integración real con un proveedor de correo (SMTP/SES/SendGrid...), ver "Reto de
// extensión" en la documentación para llevar esto a un caso real.
async function enviarEmailConfirmacion(pedido) {
  console.log("[worker] ---------------------------------------------");
  console.log("[worker] Enviando email de confirmación de pedido...");
  console.log(`[worker]   Para:      ${pedido.usuario}`);
  console.log(`[worker]   Asunto:    Confirmación de tu pedido #${pedido.id}`);
  console.log(`[worker]   Total:     ${Number(pedido.total).toFixed(2)} EUR`);
  console.log(
    `[worker]   Artículos: ${pedido.items.map((i) => `${i.cantidad}x ${i.nombre}`).join(", ")}`
  );
  console.log("[worker]   Email enviado correctamente (simulado).");
  console.log("[worker] ---------------------------------------------");
}

async function procesarPedido(orderId) {
  let intentos = 0;
  while (intentos <= config.worker.maxRetries) {
    try {
      const pedido = await db.getOrderWithItems(orderId);
      if (!pedido) {
        console.warn(`[worker] pedido #${orderId} no encontrado en la base de datos, se descarta.`);
        return;
      }
      await enviarEmailConfirmacion(pedido);
      await db.updateOrderStatus(orderId, "confirmado");
      console.log(`[worker] pedido #${orderId} confirmado correctamente.`);
      return;
    } catch (err) {
      intentos++;
      console.error(
        `[worker] error procesando el pedido #${orderId} (intento ${intentos}/${config.worker.maxRetries}):`,
        err.message
      );
      if (intentos > config.worker.maxRetries) {
        console.error(
          `[worker] pedido #${orderId} superó el número máximo de reintentos (WORKER_MAX_REINTENTOS=${config.worker.maxRetries}), queda en estado "pendiente".`
        );
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, config.worker.retryDelayMs));
    }
  }
}

async function loop() {
  // Conexión Redis DEDICADA para el consumo bloqueante (BRPOP): mientras espera un
  // pedido, esta conexión queda ocupada y no puede usarse para otros comandos.
  const blockingClient = redisClient.getClient().duplicate();
  blockingClient.on("error", (err) => {
    console.warn("[worker] error en la conexión Redis de bloqueo:", err.message);
  });

  console.log("[worker] esperando pedidos en la cola de Redis...");
  while (running) {
    try {
      const orderId = await queue.popOrderBlocking(blockingClient, config.worker.pollTimeoutSeconds);
      if (!orderId) continue; // timeout cumplido sin pedidos nuevos, volvemos a esperar
      console.log(`[worker] pedido recibido de la cola: #${orderId}`);
      await procesarPedido(orderId);
    } catch (err) {
      console.error(
        "[worker] error en el bucle principal (probablemente Redis no disponible), reintentando en 3s:",
        err.message
      );
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }

  await blockingClient.quit().catch(() => {});
}

async function main() {
  try {
    await db.comprobarConexion();
    console.log("[worker] conexión a PostgreSQL verificada correctamente.");
  } catch (err) {
    console.error(
      "[worker] AVISO: no se pudo conectar a PostgreSQL en el arranque " +
        "(revisa PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE):",
      err.message
    );
  }
  await loop();
}

const shutdown = (signal) => {
  console.log(`[worker] recibida señal ${signal}, terminando tras el pedido en curso...`);
  running = false;
  setTimeout(() => process.exit(0), 8000).unref();
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

main().catch((err) => {
  console.error("[worker] error fatal:", err);
  process.exit(1);
});
