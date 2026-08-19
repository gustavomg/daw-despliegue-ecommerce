// Acceso a PostgreSQL: catálogo de productos y pedidos (checkout transaccional).
const { Pool } = require("pg");
const config = require("./config");

let pool = null;

function getPool() {
  if (!pool) {
    pool = new Pool({
      host: config.db.host,
      port: config.db.port,
      user: config.db.user,
      password: config.db.password,
      database: config.db.database,
      max: 10,
      idleTimeoutMillis: 30000,
    });
    pool.on("error", (err) => {
      console.error("[db] error inesperado en el pool de Postgres:", err.message);
    });
  }
  return pool;
}

// Usada por /api/health y en el arranque de backend/worker: si PGDATABASE, PGUSER, etc.
// están mal configurados, esta consulta falla y el error queda registrado con claridad.
async function comprobarConexion() {
  await getPool().query("SELECT 1");
}

// Agregación por categorías. Perfil de coste opuesto al del catálogo completo: sobre
// una tabla grande obliga a recorrerla entera (caro de calcular), pero devuelve tan solo
// una fila por categoría (barato de transmitir). Es la consulta con la que, en el
// ejercicio 1 de la guía de despliegue, se ve a la caché rendir de verdad.
async function getResumenPorCategoria() {
  const { rows } = await getPool().query(
    `SELECT categoria,
            COUNT(*)::int                AS unidades,
            AVG(precio)::numeric(10, 2)  AS precio_medio,
            MIN(precio)                  AS precio_min,
            MAX(precio)                  AS precio_max,
            SUM(stock)::int              AS stock_total
       FROM products
      GROUP BY categoria
      ORDER BY categoria`
  );
  return rows;
}

async function getAllProducts() {
  const { rows } = await getPool().query(
    "SELECT id, nombre, precio, stock, categoria FROM products ORDER BY id"
  );
  return rows;
}

// Crea un pedido de forma transaccional a partir del contenido del carrito:
//  1) bloquea las filas de producto implicadas (SELECT ... FOR UPDATE) para evitar que
//     dos checkouts concurrentes vendan el mismo stock dos veces,
//  2) valida que hay stock suficiente,
//  3) inserta el pedido (estado "pendiente") y sus líneas,
//  4) descuenta el stock,
//  5) confirma la transacción (o la revierte entera si algo falla).
//
// carritoRaw: objeto { [productId]: cantidad } tal como se guarda en Redis (cart.js).
async function crearPedido(usuario, carritoRaw) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");

    const lineas = [];
    let total = 0;

    for (const [productId, cantidadStr] of Object.entries(carritoRaw)) {
      const cantidad = Number(cantidadStr);
      const { rows } = await client.query(
        "SELECT id, nombre, precio, stock FROM products WHERE id = $1 FOR UPDATE",
        [productId]
      );
      const producto = rows[0];
      if (!producto) {
        throw new Error(`El producto ${productId} ya no existe en el catálogo`);
      }
      if (producto.stock < cantidad) {
        throw new Error(
          `Stock insuficiente para "${producto.nombre}" (disponible: ${producto.stock}, solicitado: ${cantidad})`
        );
      }
      total += Number(producto.precio) * cantidad;
      lineas.push({
        productId: producto.id,
        nombre: producto.nombre,
        cantidad,
        precio: producto.precio,
      });
    }

    if (lineas.length === 0) {
      throw new Error("El carrito está vacío");
    }

    const { rows: pedidoRows } = await client.query(
      `INSERT INTO orders (usuario, total, estado) VALUES ($1, $2, 'pendiente')
       RETURNING id, usuario, total, estado, creado_en`,
      [usuario, total]
    );
    const pedido = pedidoRows[0];

    for (const linea of lineas) {
      await client.query(
        `INSERT INTO order_items (order_id, product_id, cantidad, precio_unitario)
         VALUES ($1, $2, $3, $4)`,
        [pedido.id, linea.productId, linea.cantidad, linea.precio]
      );
      await client.query("UPDATE products SET stock = stock - $1 WHERE id = $2", [
        linea.cantidad,
        linea.productId,
      ]);
    }

    await client.query("COMMIT");
    return { ...pedido, items: lineas };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function getOrderWithItems(orderId) {
  const { rows: pedidoRows } = await getPool().query(
    "SELECT id, usuario, total, estado, creado_en FROM orders WHERE id = $1",
    [orderId]
  );
  const pedido = pedidoRows[0];
  if (!pedido) return null;

  const { rows: items } = await getPool().query(
    `SELECT oi.product_id, p.nombre, oi.cantidad, oi.precio_unitario
     FROM order_items oi
     JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = $1
     ORDER BY oi.product_id`,
    [orderId]
  );
  return { ...pedido, items };
}

// Usada por el worker para marcar un pedido como "confirmado" tras "enviar" el email.
async function updateOrderStatus(orderId, estado) {
  await getPool().query("UPDATE orders SET estado = $1 WHERE id = $2", [estado, orderId]);
}

// Usada por /metrics: recuento de pedidos agrupados por estado.
async function contarPedidosPorEstado() {
  const { rows } = await getPool().query("SELECT estado, COUNT(*) AS n FROM orders GROUP BY estado");
  return rows;
}

module.exports = {
  getPool,
  comprobarConexion,
  getAllProducts,
  getResumenPorCategoria,
  crearPedido,
  getOrderWithItems,
  updateOrderStatus,
  contarPedidosPorEstado,
};
