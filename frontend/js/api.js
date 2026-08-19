// Pequeña capa de acceso a la API. Las rutas son relativas ("/api/...") porque, en
// producción, Nginx sirve este frontend estático Y hace de proxy inverso hacia el
// backend en el mismo origen (ver nginx/nginx.conf) -> no hay problemas de CORS ni hay
// que hardcodear hosts/puertos en el frontend.
const Api = (() => {
  const TOKEN_KEY = "shoplite_carrito_token";

  // El "token" identifica el carrito del cliente en Redis (ver backend/src/cart.js).
  // Se genera una vez en el navegador y se reutiliza mientras dure el localStorage.
  function getToken() {
    let token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      token = crypto.randomUUID();
      localStorage.setItem(TOKEN_KEY, token);
    }
    return token;
  }

  async function getProductos() {
    const res = await fetch("/api/products");
    const cache = res.headers.get("X-Cache");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Error ${res.status}`);
    }
    return { productos: data.productos || [], cache };
  }

  async function addAlCarrito(productId, cantidad) {
    const res = await fetch("/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: getToken(), productId, cantidad }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Error ${res.status}`);
    }
    return data;
  }

  async function getCarrito() {
    const res = await fetch(`/api/cart/${encodeURIComponent(getToken())}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Error ${res.status}`);
    }
    return data;
  }

  async function checkout(usuario) {
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: getToken(), usuario }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Error ${res.status}`);
    }
    return data;
  }

  async function getPedido(id) {
    const res = await fetch(`/api/orders/${encodeURIComponent(id)}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Error ${res.status}`);
    }
    return data;
  }

  return { getToken, getProductos, addAlCarrito, getCarrito, checkout, getPedido };
})();
