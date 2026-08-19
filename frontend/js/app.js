// Lógica de la página principal de ShopLite: catálogo, carrito y checkout.
document.addEventListener("DOMContentLoaded", () => {
  cargarCatalogo();
  cargarCarrito();

  document.getElementById("form-checkout").addEventListener("submit", async (e) => {
    e.preventDefault();
    const usuario = document.getElementById("input-usuario").value.trim();
    const mensaje = document.getElementById("checkout-mensaje");
    mensaje.textContent = "";
    mensaje.className = "mensaje";
    try {
      const pedido = await Api.checkout(usuario);
      window.location.href = `confirmacion.html?id=${encodeURIComponent(pedido.id)}`;
    } catch (err) {
      mensaje.textContent = `No se pudo completar el pedido: ${err.message}`;
      mensaje.className = "mensaje error";
    }
  });
});

async function cargarCatalogo() {
  const contenedor = document.getElementById("catalogo");
  const badgeCache = document.getElementById("badge-cache");
  contenedor.innerHTML = "<p>Cargando catálogo...</p>";
  try {
    const inicio = performance.now();
    const { productos, cache } = await Api.getProductos();
    const ms = Math.round(performance.now() - inicio);

    // Cabecera X-Cache (HIT/MISS): útil para el ejercicio de medir el efecto de la
    // caché de Redis en el tiempo de respuesta (ver guía de despliegue, ejercicio 1).
    badgeCache.textContent = cache ? `X-Cache: ${cache} (${ms} ms)` : `(${ms} ms)`;
    badgeCache.className = `badge ${cache === "HIT" ? "badge-hit" : "badge-miss"}`;

    contenedor.innerHTML = "";
    if (productos.length === 0) {
      contenedor.innerHTML = "<p>No hay productos en el catálogo.</p>";
      return;
    }

    productos.forEach((p) => {
      const card = document.createElement("article");
      card.className = "producto";
      card.innerHTML = `
        <h3>${escaparHtml(p.nombre)}</h3>
        <p class="categoria">${escaparHtml(p.categoria)}</p>
        <p class="precio">${Number(p.precio).toFixed(2)} €</p>
        <p class="stock">Stock: ${p.stock}</p>
        <div class="acciones">
          <input type="number" min="1" max="${p.stock}" value="1" class="cantidad" />
          <button ${p.stock === 0 ? "disabled" : ""}>Añadir</button>
        </div>
      `;
      card.querySelector("button").addEventListener("click", async () => {
        const cantidad = Number(card.querySelector(".cantidad").value) || 1;
        try {
          await Api.addAlCarrito(p.id, cantidad);
          await cargarCarrito();
        } catch (err) {
          alert(`No se pudo añadir el producto al carrito: ${err.message}`);
        }
      });
      contenedor.appendChild(card);
    });
  } catch (err) {
    contenedor.innerHTML = `<p class="mensaje error">No se pudo cargar el catálogo: ${err.message}</p>`;
  }
}

async function cargarCarrito() {
  const contenedor = document.getElementById("carrito-items");
  const totalEl = document.getElementById("carrito-total");
  try {
    const { items, total } = await Api.getCarrito();
    if (!items || items.length === 0) {
      contenedor.innerHTML = "<p>Tu carrito está vacío.</p>";
    } else {
      contenedor.innerHTML = items
        .map(
          (i) => `
        <div class="carrito-item">
          <span>${i.cantidad} x ${escaparHtml(i.nombre)}</span>
          <span>${Number(i.subtotal).toFixed(2)} €</span>
        </div>
      `
        )
        .join("");
    }
    totalEl.textContent = `Total: ${Number(total || 0).toFixed(2)} €`;
  } catch (err) {
    contenedor.innerHTML = `<p class="mensaje error">Carrito no disponible: ${err.message}</p>`;
  }
}

function escaparHtml(texto) {
  const div = document.createElement("div");
  div.textContent = texto;
  return div.innerHTML;
}
