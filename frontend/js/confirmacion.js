// Página de confirmación de pedido: consulta periódicamente el estado del pedido
// (polling simple) hasta que el worker lo marque como "confirmado" (o se agote el
// número de intentos, lo que ayuda a detectar visualmente el escenario "worker caído").
document.addEventListener("DOMContentLoaded", () => {
  const params = new URLSearchParams(window.location.search);
  const id = params.get("id");
  const contenedor = document.getElementById("confirmacion");

  if (!id) {
    contenedor.innerHTML = '<p class="mensaje error">No se indicó ningún pedido.</p>';
    return;
  }

  let intentos = 0;
  const maxIntentos = 30; // ~60s de polling cada 2s

  async function consultar() {
    intentos++;
    try {
      const pedido = await Api.getPedido(id);
      renderPedido(pedido);
      if (pedido.estado === "pendiente" && intentos < maxIntentos) {
        setTimeout(consultar, 2000);
      } else if (pedido.estado === "pendiente") {
        const aviso = document.getElementById("pedido-aviso");
        if (aviso) {
          aviso.textContent =
            'El pedido lleva mucho tiempo en estado "pendiente". Comprueba que el ' +
            'servicio "worker" esté en marcha con "docker compose ps" y revisa sus logs ' +
            'con "docker compose logs worker".';
        }
      }
    } catch (err) {
      contenedor.innerHTML = `<p class="mensaje error">No se pudo consultar el pedido: ${err.message}</p>`;
    }
  }

  function renderPedido(pedido) {
    contenedor.innerHTML = `
      <h2>Pedido #${pedido.id}</h2>
      <p>Cliente: ${escaparHtml(pedido.usuario)}</p>
      <p>Estado: <span class="estado estado-${pedido.estado}">${pedido.estado}</span></p>
      <p>Total: ${Number(pedido.total).toFixed(2)} €</p>
      <ul>
        ${pedido.items
          .map(
            (i) =>
              `<li>${i.cantidad} x ${escaparHtml(i.nombre)} (${Number(i.precio_unitario).toFixed(2)} €/ud)</li>`
          )
          .join("")}
      </ul>
      <p id="pedido-aviso" class="aviso"></p>
    `;
  }

  function escaparHtml(texto) {
    const div = document.createElement("div");
    div.textContent = texto;
    return div.innerHTML;
  }

  consultar();
});
