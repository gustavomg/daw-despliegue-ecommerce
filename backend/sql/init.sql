-- ShopLite: esquema de base de datos y datos de ejemplo (seed).
--
-- Este script se monta en /docker-entrypoint-initdb.d/ del contenedor "db" (ver
-- docker-compose.yml). La imagen oficial de Postgres ejecuta automáticamente todos los
-- .sql de esa carpeta, pero SOLO la primera vez que se inicializa el volumen de datos
-- (db_data). Si el volumen ya existe, este script no se vuelve a ejecutar; para forzar
-- una nueva siembra hay que "docker compose down -v" (borra los datos) y volver a
-- arrancar.

CREATE TABLE IF NOT EXISTS products (
    id          SERIAL PRIMARY KEY,
    nombre      VARCHAR(150)   NOT NULL,
    precio      NUMERIC(10,2)  NOT NULL CHECK (precio >= 0),
    stock       INTEGER        NOT NULL DEFAULT 0 CHECK (stock >= 0),
    categoria   VARCHAR(60)    NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
    id          SERIAL PRIMARY KEY,
    usuario     VARCHAR(120)   NOT NULL,
    total       NUMERIC(10,2)  NOT NULL DEFAULT 0,
    estado      VARCHAR(20)    NOT NULL DEFAULT 'pendiente'
                CHECK (estado IN ('pendiente', 'confirmado', 'error')),
    creado_en   TIMESTAMPTZ    NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_items (
    order_id        INTEGER        NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id      INTEGER        NOT NULL REFERENCES products(id),
    cantidad        INTEGER        NOT NULL CHECK (cantidad > 0),
    precio_unitario NUMERIC(10,2)  NOT NULL,
    PRIMARY KEY (order_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_orders_estado ON orders (estado);

-- Datos de ejemplo (seed): catálogo inicial de ~10 productos.
INSERT INTO products (nombre, precio, stock, categoria) VALUES
    ('Teclado mecánico RGB',        59.90, 25, 'informática'),
    ('Ratón inalámbrico',           19.95, 40, 'informática'),
    ('Monitor 24" Full HD',        129.00, 15, 'informática'),
    ('Auriculares Bluetooth',       34.50, 30, 'audio'),
    ('Altavoz portátil',            45.00, 20, 'audio'),
    ('Mochila para portátil',       27.99, 18, 'accesorios'),
    ('Funda protectora tablet',     14.50, 35, 'accesorios'),
    ('Cargador USB-C 65W',          22.00, 50, 'accesorios'),
    ('Webcam Full HD',              39.99, 22, 'informática'),
    ('Disco SSD 1TB',               79.90, 12, 'informática')
ON CONFLICT DO NOTHING;
