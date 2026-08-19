// Construye la app de Express de forma aislada (sin arrancar el puerto ni comprobar la
// BD/Redis), para poder reutilizarla desde server.js sin efectos colaterales.
const express = require("express");
const cors = require("cors");
const routes = require("./routes");
const metrics = require("./metrics");

function createApp() {
  const app = express();

  // Detrás de nginx (proxy inverso): confiamos en la cabecera X-Forwarded-For para que
  // req.ip refleje la IP real del cliente y no la IP interna de nginx (importante para
  // el rate limiting del checkout, ver rateLimit.js).
  app.set("trust proxy", true);

  app.use(cors());
  app.use(express.json());

  app.use("/api", routes);

  app.get("/metrics", async (req, res) => {
    res.set("Content-Type", "text/plain; charset=utf-8");
    res.send(await metrics.renderMetrics());
  });

  // Manejador de errores genérico: evita que una excepción no controlada tumbe el
  // proceso completo y devuelve una respuesta homogénea al cliente.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error("[app] error no controlado:", err);
    res.status(500).json({ error: "Error interno del servidor" });
  });

  return app;
}

module.exports = { createApp };
