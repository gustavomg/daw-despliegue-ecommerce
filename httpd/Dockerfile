# Imagen Apache a medida: sirve el frontend estático de ShopLite Y actúa de proxy inverso
# hacia el backend (mismo origen para el navegador -> sin problemas de CORS).
#
# Es el equivalente exacto de nginx/Dockerfile: mismo papel, misma aplicación detrás y el
# mismo resultado visible en el navegador. Lo que cambia es CÓMO se configura, y esa
# comparación es el objeto de estudio de la UT2.
FROM httpd:2.4-alpine

# ── Módulos ────────────────────────────────────────────────────────────────────────────
# Primera diferencia grande con Nginx: en Apache cada funcionalidad vive en un módulo que
# hay que CARGAR EXPLÍCITAMENTE. La imagen oficial trae casi todos comentados en
# conf/httpd.conf; aquí se descomentan los que ShopLite necesita. En Nginx no existe este
# paso porque proxy_pass, gzip y compañía vienen compilados de serie en la imagen.
#
#   proxy, proxy_http .............. proxy inverso hacia el backend
#   rewrite ........................ equivalente del "try_files ... /index.html" de Nginx
#   headers ........................ añadir/quitar cabeceras (X-Forwarded-Proto)
#   deflate, filter ................ compresión de las respuestas
#   proxy_balancer, lbmethod_*,
#   slotmem_shm, watchdog, status .. NO se usan todavía: quedan listos para el ejercicio
#                                    de balanceo de carga de la UT2 (ver httpd/shoplite.conf)
RUN sed -i \
      -e 's|^#\(LoadModule proxy_module .*\)|\1|' \
      -e 's|^#\(LoadModule proxy_http_module .*\)|\1|' \
      -e 's|^#\(LoadModule proxy_balancer_module .*\)|\1|' \
      -e 's|^#\(LoadModule lbmethod_byrequests_module .*\)|\1|' \
      -e 's|^#\(LoadModule slotmem_shm_module .*\)|\1|' \
      -e 's|^#\(LoadModule watchdog_module .*\)|\1|' \
      -e 's|^#\(LoadModule status_module .*\)|\1|' \
      -e 's|^#\(LoadModule rewrite_module .*\)|\1|' \
      -e 's|^#\(LoadModule headers_module .*\)|\1|' \
      -e 's|^#\(LoadModule deflate_module .*\)|\1|' \
      -e 's|^#\(LoadModule filter_module .*\)|\1|' \
      conf/httpd.conf
# ── EJERCICIO DE HTTPS (UT2) · paso 1 de 2 en este fichero ─────────────────────────────
# Para activar TLS hacen falta dos módulos más, y se dejan sin cargar a propósito: en
# Apache, una directiva NO EXISTE hasta que cargas el módulo que la aporta. Si escribes
# SSLEngine sin mod_ssl, el servidor ni siquiera arranca; falla al leer la configuración
# con "Invalid command 'SSLEngine'". Merece la pena provocarlo una vez antes de arreglarlo.
#
#   mod_ssl ............. obligatorio: aporta SSLEngine, SSLCertificateFile y compañía.
#   mod_socache_shmcb ... solo por la línea SSLSessionCache del bloque de httpd/shoplite.conf.
#
# Descomenta este RUN COMPLETO (las cuatro líneas, incluida la del final):
#
# RUN sed -i \
#       -e 's|^#\(LoadModule ssl_module .*\)|\1|' \
#       -e 's|^#\(LoadModule socache_shmcb_module .*\)|\1|' \
#       conf/httpd.conf

# ── EJERCICIO DE HTTPS (UT2) · paso 2 de 2 en este fichero ─────────────────────────────
# Los certificados entran EN LA IMAGEN, no como volumen. El motivo es el "RUN httpd -t" del
# final: comprueba la configuración durante la construcción, y SSLCertificateFile falla si
# el fichero no existe todavía. Con el certificado dentro, la comprobación sigue sirviendo.
#
# Nota honesta: meter un certificado dentro de una imagen NO se hace en producción, porque
# la clave privada queda en una capa que se puede publicar. Aquí es aceptable porque es
# autofirmado y solo vale para el aula. En producción se monta en ejecución o se inyecta
# como secreto, y entonces la comprobación de la construcción hay que hacerla de otra forma.
#
# Genera antes los certificados en httpd/certs/ y descomenta esta línea:
#
# COPY httpd/certs/ /usr/local/apache2/certs/

# ── Configuración propia ───────────────────────────────────────────────────────────────
# Se añade como fichero aparte y se incluye al final del httpd.conf de la imagen, en lugar
# de reemplazarlo entero: así lo que hay que leer para entender ShopLite son 60 líneas y no
# 500. Es la práctica habitual en Apache (conf/extra/ + Include).
COPY httpd/shoplite.conf /usr/local/apache2/conf/extra/shoplite.conf
RUN printf '\n# --- Configuración propia de ShopLite ---\nInclude conf/extra/shoplite.conf\n' \
      >> conf/httpd.conf

# ── Frontend estático ──────────────────────────────────────────────────────────────────
# Va COCINADO DENTRO de la imagen, igual que en el frontal Nginx. Consecuencia práctica:
# si tocas algo de frontend/ hay que reconstruir con "--build"; sin él verás la versión
# anterior sin ningún aviso.
COPY frontend/ /usr/local/apache2/htdocs/

# ── Verificación en tiempo de construcción ─────────────────────────────────────────────
# "httpd -t" comprueba la sintaxis de toda la configuración. Si un sed no hubiera
# encontrado su línea, o si una directiva necesitara un módulo que no está cargado, la
# construcción falla AQUÍ, con un mensaje claro, en lugar de fallar al arrancar.
RUN httpd -t

# Comprobación de salud. Se usa 127.0.0.1 y NO "localhost" a propósito: dentro del
# contenedor "localhost" puede resolverse primero a ::1 (IPv6), y como Apache escucha con
# "Listen 80" (solo IPv4), el wget de BusyBox fallaría sin reintentar. El contenedor
# aparecería como "unhealthy" aunque estuviese sirviendo peticiones con normalidad.
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O- http://127.0.0.1:80/ >/dev/null || exit 1
