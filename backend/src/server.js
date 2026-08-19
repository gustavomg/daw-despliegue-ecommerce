// Punto de entrada del servicio "backend": API HTTP de ShopLite (catálogo, carrito,
// checkout, consulta de pedidos, salud y métricas). El servicio "worker" usa el mismo
// código base pero arranca desde worker.js (ver docker-compose.yml).
const config = require("./config");
const db = require("./db");
const redisClient = require("./redisClient");
const { createApp } = require("./app");

async function main() {
  const app = createApp();

  // Comprobamos la conexión a Postgres en el arranque. Si falla (por ejemplo,
  // PGDATABASE mal escrito) NO detenemos el proceso: lo dejamos vivo para que
  // /api/health lo refleje como "error" y el alumnado pueda diagnosticarlo con
  // "docker compose ps" / "docker compose logs backend" en lugar de ver el contenedor
  // reiniciándose en bucle sin explicación.
  try {
    await db.comprobarConexion();
    console.log("[server] conexión a PostgreSQL verificada correctamente.");
  } catch (err) {
    console.error(
      "[server] AVISO: no se pudo conectar a PostgreSQL en el arranque " +
        "(revisa PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE):",
      err.message
    );
  }

  // Inicializa el cliente de Redis. No es bloqueante: si Redis no está disponible, la
  // app arranca igualmente en modo degradado (ver redisClient.js).
  redisClient.getClient();

  const server = app.listen(config.port, () => {
    console.log(`[server] backend escuchando en el puerto ${config.port} (entorno: ${config.nodeEnv})`);
  });

  const shutdown = (signal) => {
    console.log(`[server] recibida señal ${signal}, cerrando ordenadamente...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  console.error("[server] error fatal en el arranque:", err);
  process.exit(1);
});
