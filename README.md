# ShopLite

Proyecto de práctica del módulo **Despliegue de Aplicaciones Web** (2º CFGS DAW / FP).

Comercio electrónico simple: catálogo de productos, carrito, checkout y confirmación
**asíncrona** de pedidos. El código está completo y funciona de verdad (no es un stub):
el trabajo del alumnado es desplegarlo con Docker Compose, experimentar con cambios de
configuración y diagnosticar los errores intencionados descritos en la guía de despliegue.

## Documentación

La guía completa está en [`documentacion/Guia_Despliegue_y_Ejercicios_Ecommerce.docx`](./documentacion/Guia_Despliegue_y_Ejercicios_Ecommerce.docx):
arquitectura de componentes, despliegue paso a paso, ejercicios de experimentación y
escenarios de diagnóstico de errores.

## Arquitectura

```
                         ┌───────────────────────┐
   navegador  ───────▶   │  frontal HTTP          │
                         │  Apache  (puerto 8080) │
                         │  o Nginx (puerto 8081) │
                         │  estático + proxy /api/│
                         └──────────┬─────────────┘
                                    │
                                    ▼
                         ┌───────────────────────┐        ┌───────────────┐
                         │  backend (API REST)    │──────▶ │  db (Postgres) │
                         │  Node 22 + Express      │        │  products      │
                         │                         │◀───────│  orders        │
                         └──────────┬──────────────┘        │  order_items   │
                                    │  cachea catálogo        └───────────────┘
                                    │  carrito, rate-limit            ▲
                                    │  encola pedido pendiente        │
                                    ▼                                  │
                         ┌───────────────────────┐                    │
                         │  redis                 │                    │
                         │  caché · carrito ·      │                    │
                         │  cola de pedidos ·      │                    │
                         │  rate limiting          │                    │
                         └──────────┬──────────────┘                    │
                                    │ BRPOP (cola de pedidos)           │
                                    ▼                                  │
                         ┌───────────────────────┐                    │
                         │  worker                │────────────────────┘
                         │  procesa la cola,       │  marca el pedido como
                         │  "envía" email          │  "confirmado"
                         └───────────────────────┘
```

Flujo de datos típico: **catálogo cacheado** (`GET /api/products`, Redis) → **carrito**
(`POST /api/cart`, Redis) → **checkout** (`POST /api/orders`: valida stock y crea el
pedido en Postgres con estado `pendiente`, aplica rate limiting) → **cola de Redis** →
**worker** (consume la cola, simula el email de confirmación y marca el pedido como
`confirmado` en Postgres) → **confirmación** (`GET /api/orders/:id`, la página
`confirmacion.html` hace polling hasta ver el cambio de estado).

## Servicios y puertos

| Servicio  | Imagen base        | Rol                                              | Puerto publicado |
|-----------|---------------------|---------------------------------------------------|------------------|
| `db`      | `postgres:16-alpine`| Catálogo y pedidos                                | — (interno 5432) |
| `redis`   | `redis:7-alpine`    | Caché, carrito, cola de pedidos, rate limiting     | — (interno 6379) |
| `backend` | `node:22-alpine`    | API REST (catálogo, carrito, checkout, pedidos)    | — (interno 3000) |
| `worker`  | `node:22-alpine`    | Consume la cola de pedidos y los confirma          | — (sin puerto)   |
| `apache`  | `httpd:2.4-alpine`  | Frontal HTTP: estático + proxy inverso *(perfil `apache`)* | `HTTP_PORT` (8080) |
| `nginx`   | `nginx:1.27-alpine` | El mismo papel, con Nginx *(perfil `nginx`)*       | `HTTP_PORT_NGINX` (8081) |

Solo el frontal HTTP publica puerto al host: todo lo demás vive dentro de la red interna
`shoplite_net` y se accede a través del proxy inverso.

### Dos frontales para la misma aplicación

ShopLite trae **dos implementaciones del frontal HTTP** que hacen exactamente lo mismo con
configuraciones muy distintas: `httpd/shoplite.conf` y `nginx/nginx.conf`. Se eligen con
`COMPOSE_PROFILES` en el `.env`:

| `COMPOSE_PROFILES` | Qué levanta | Dónde responde |
|--------------------|-------------|----------------|
| `apache` *(por defecto)* | solo el frontal Apache | `http://localhost:8080/` |
| `nginx`                  | solo el frontal Nginx  | `http://localhost:8081/` |
| `apache,nginx`           | los dos a la vez, sobre el mismo backend | 8080 y 8081 |

La tercera opción es la interesante para la UT2: permite comparar los dos servidores
—cabeceras devueltas, registros, comportamiento ante un backend caído, resultados de una
medición con `ab`— sin cambiar nada por debajo.

> **Aviso.** Si `COMPOSE_PROFILES` no está definido no se levanta ningún frontal. Los
> contenedores de datos arrancan con normalidad y el navegador no responde, sin ningún
> mensaje de error que lo explique. Si te ocurre, revisa el `.env`.

## Arranque rápido

```bash
cp .env.example .env    # y ajusta los valores si lo necesitas
docker compose up -d --build
docker compose ps
curl http://localhost:8080/api/health
```

Abre `http://localhost:8080/` en el navegador.

## Decisiones de construcción

**Una sola imagen para `backend` y `worker`.** Ambos servicios comparten exactamente el
mismo código fuente (`db.js`, `redisClient.js`, `config.js`...) y las mismas
dependencias; lo único que cambia es el punto de entrada (`src/server.js` frente a
`src/worker.js`). En vez de duplicar el Dockerfile, `docker-compose.yml` construye la
misma imagen (`backend/Dockerfile`) dos veces y selecciona el proceso con `command:`.
Esto evita mantener dos Dockerfiles casi idénticos y dos `package.json` sincronizados a
mano; el coste es que el `worker` "hereda" del Dockerfile un `HEALTHCHECK` pensado para
HTTP, así que se deshabilita explícitamente en su definición de `docker-compose.yml`
(`healthcheck: disable: true`) — ver la guía de despliegue para el porqué pedagógico de
esta decisión (ejercicio de diagnóstico "condición de carrera / healthcheck").

## Estructura

```
PROYECTO_ECOMMERCE/
├── backend/            API REST + worker (Node.js/Express, pg, ioredis)
│   ├── src/             Código fuente modular (config, db, redis, cache, cart, queue...)
│   └── sql/init.sql     Esquema + datos de ejemplo (seed) de PostgreSQL
├── frontend/            Catálogo, carrito, checkout y confirmación (HTML/CSS/JS)
├── httpd/                Imagen Apache a medida (estático + proxy inverso) — frontal por defecto
├── nginx/                Imagen Nginx a medida, el mismo papel resuelto con Nginx
├── documentacion/        Guía de despliegue y ejercicios (.docx)
├── docker-compose.yml
└── .env.example
```

## Desarrollo local del backend (sin Docker)

```bash
cd backend
npm install
cp .env.example .env   # y ajusta PGHOST/REDIS_URL a localhost
npm run dev              # backend con recarga automática
npm run worker           # en otra terminal, si quieres probar el worker
```
