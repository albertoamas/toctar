# Registro del servidor — TocTar Detailing

Qué tiene el VPS de producción y pruebas, cómo se configuró y cómo se mantiene. Se actualiza cada vez que se toca la máquina. Paso a paso del despliegue completo: `guia-de-despliegue.md`.

> **Nada secreto en este archivo.** La frase de la clave SSH, las contraseñas y los tokens van solo en el gestor de contraseñas de YankoSoft. La IP sí está aquí: es pública.

## Datos

| | |
|---|---|
| Proveedor | Hetzner Cloud, cuenta del negocio (`toctartarija@gmail.com`), proyecto **TocTar**. YankoSoft entra con su cuenta personal como miembro **Admin** |
| Nombre | `toctar` |
| Plan | **CX23**, Cost-Optimized, x86: 2 vCPU, 4 GB de RAM, 40 GB de disco |
| Ubicación | Nuremberg (nbg1), Alemania |
| Sistema | **Ubuntu 26.04 LTS**, con soporte hasta 2031 |
| IPv4 e IPv6 | En Hetzner → servidor `toctar`. No se escriben aquí: el repositorio es público (se sacaron el 02/12/2026) |
| Creado | 23/10/2026 |
| Protecciones | **Delete protection** y **Rebuild protection** activadas. Para borrar o reinstalar, primero hay que desactivarlas a mano en **Settings** |
| Backups de Hetzner | **Desactivados**: lo decide el dueño (cuestan un 20 % del plan). La base se respalda igual a R2 (guía, paso 8) |
| Costo | Unos USD 7 al mes (plan USD 6,49 + IPv4), sin impuestos. Con backups, unos USD 8,50 |

### Por qué este plan

- **Cost-Optimized y no Regular Performance:** en el ajuste de precios de Hetzner del 15/06/2026, la línea CPX ("Regular Performance") subió a unos USD 23 al mes por 4 GB, y la CX apenas a USD 6,49. TocTar no necesita más: las fotos se sirven desde Cloudflare R2, el sitio sale de caché y el panel lo usan unas 3 personas. Lo que más memoria pide es compilar al desplegar, y para eso está el swap.
- **Nuremberg:** la mejor latencia de Hetzner desde Tarija en Europa (unos 216 ms). En EE. UU. Hetzner no ofrece la línea Cost-Optimized.
- **Ubuntu 26.04:** LTS, soportado por el instalador de Coolify (todas las LTS) y por Docker. Si Coolify fallara por la versión, con el servidor vacío se reinstalaba con 24.04 (Rebuild).
- **Si queda chico:** **Rescale** a CX33 (8 GB) desde el panel, en minutos y sin reinstalar. Ojo: un Rescale pasa al precio vigente en ese momento.

## Acceso

- **Solo con clave SSH**, nunca con contraseña. La clave es `~/.ssh/toctar` en la PC de YankoSoft, protegida con una frase guardada en el gestor (entrada "SSH TocTar Hetzner"). En Hetzner está cargada como `toctar-hetzner`.
- Para entrar:
  ```powershell
  ssh -i $env:USERPROFILE\.ssh\toctar root@<IP del servidor>
  ```
- **Si se pierde la clave o su frase**, no hay forma de recuperarla. Se crea una nueva (`ssh-keygen -t ed25519 -C "toctar-hetzner" -f ...`), se carga en Hetzner y se entra por la **consola web** del servidor (Hetzner → servidor → **Console**) para agregarla a `/root/.ssh/authorized_keys`. Con el servidor vacío, es más simple borrarlo y crearlo de nuevo, como se hizo el 23/10.
- **Lección del 23/10:** la primera clave quedó inservible porque la frase se escribió mal al crearla (no se ve mientras se escribe). Desde entonces, la frase se crea primero en el gestor y se **pega** con clic derecho, y se comprueba con `ssh-keygen -y -f ~/.ssh/toctar` antes de usarla.

## Firewall de Hetzner (`toctar-web`)

Aplicado al servidor `toctar`. Todo lo que no está en la lista se descarta: un puerto sin regla da "Connection timed out", no "connection refused".

| Entrante | Puerto | Origen | Para qué |
|---|---|---|---|
| TCP | 22 | Any | SSH, solo con clave |
| TCP | 80 | Any | http: Coolify saca los certificados y redirige a https |
| TCP | 443 | Any | https: el sitio, el panel y Coolify |

- Salientes: todo permitido.
- **El 8000** (panel de Coolify) estuvo abierto solo mientras se configuraba; se cerró el 24/10, cuando Coolify tuvo su dominio con https.
- **El 3000 nunca se abre:** la app solo se alcanza por el proxy de Coolify.
- **Desde el 02/12/2026, producción va directo, sin el proxy de Cloudflare** (abajo, "Lentitud del 02/12/2026"): al 80 y al 443 se les sumaron reglas con origen **Any IPv4 / Any IPv6**, sin borrar las de Cloudflare. Hoy el firewall tiene 5 reglas: 22 desde Any, 80 y 443 desde los rangos de Cloudflare, y 80 y 443 desde Any. Para volver a cerrarlo: borrar las dos reglas "Any" del 80 y el 443, **después** de volver a poner la nube naranja (al revés, producción deja de responder).
- **Con el proxy de Cloudflare (nube naranja, `guia-de-despliegue.md`, paso 3b), aplicado el 14/11/2026:** el 80 y el 443 aceptan solo los rangos de Cloudflare (los 22 de https://www.cloudflare.com/ips-v4 y /ips-v6); el 22 sigue abierto para SSH, solo con llave. `pruebas` y `coolify` en naranja; `@` y `www` también en naranja desde el 14/11, con el secreto propio de producción y su regla (responden 526 hasta que producción se despliegue y saque su certificado).
- Cuando se creó, el firewall no traía la regla del 22 y SSH no respondía. Se agregó a mano.

## Qué se le hizo (23/10/2026)

Por SSH, como `root`, en este orden:

1. **Sistema al día:**
   ```bash
   apt update && apt full-upgrade -y
   ```
2. **Actualizaciones de seguridad automáticas y fail2ban** (bloquea a quien prueba entrar muchas veces):
   ```bash
   apt install -y unattended-upgrades fail2ban && dpkg-reconfigure -f noninteractive unattended-upgrades && systemctl enable --now fail2ban
   ```
3. **Swap de 4 GB**, usado solo cuando hace falta (al compilar):
   ```bash
   fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
   echo '/swapfile none swap sw 0 0' >> /etc/fstab
   echo 'vm.swappiness=10' > /etc/sysctl.d/99-swap.conf && sysctl --system
   ```
4. **SSH solo con clave**, en `/etc/ssh/sshd_config.d/99-toctar.conf`:
   ```
   PasswordAuthentication no
   KbdInteractiveAuthentication no
   PermitRootLogin prohibit-password
   ```
   Se aplicó con `sshd -t && systemctl restart ssh`, probando antes de cerrar que una segunda sesión entraba.
5. **Reinicio** para cargar el núcleo nuevo. Quedó en `7.0.0-38-generic`.

Comprobación final:
```bash
uname -r && free -h | grep Swap && systemctl is-active fail2ban
# 7.0.0-38-generic · Swap: 4.0Gi · active
```

## Coolify (24/10/2026)

Instalado con el instalador oficial (`curl -fsSL https://cdn.coollabs.io/coolify/install.sh | bash`), que también instaló Docker. Se usa por esto: https automático, despliegue en cada push, dos entornos, respaldos a R2 con retención, logs y rollback. Desventajas conocidas y cómo se cuidan: es software en beta (sus menús cambian), consume unos 0,5 a 1 GB de RAM y su panel está en internet. Por eso: verificación en dos pasos, actualizarlo cuando avise (no en semana de demo) y respaldos fuera del servidor.

- **Panel:** `https://coolify.toctardetailing.com` (Let's Encrypt; se renueva solo). Zona horaria **UTC**. El puerto 8000 ya está cerrado: `http://<IP del servidor>:8000` no responde.
- **Usuarios:** el administrador es la cuenta de YankoSoft (correo de trabajo; contraseña en el gestor). **Pendiente:** su verificación en dos pasos, e invitar al dueño en **Team** con rol Admin u Owner y sus propios dos pasos.
- **Servidor:** "This machine" (localhost).
- **GitHub:** GitHub App **`toctar-github`** (en Integrations), instalada **solo** en `albertoamas/toctar`, con permisos de lectura (Contents, Metadata, Email), sin vistas previas por PR ni runners de Actions.
- **Proyecto `TocTar`**, con dos entornos:

| | Pruebas | Producción |
|---|---|---|
| App | `toctar-pruebas` | `toctar-produccion` |
| Rama | `develop` | `main` |
| Dominio | `https://pruebas.toctardetailing.com` (noindex) | `https://toctardetailing.com` (Indexable) y `https://www.toctardetailing.com`, que redirige al principal |
| Base | `toctar-db-pruebas` | `toctar-db-produccion` |
| Estado | **En línea desde el 24/10/2026** | Configurada, **sin desplegar**: se publica con el merge `develop` → `main` al aceptarse la entrega |

- **Las dos apps:** fuente GitHub App (no "Deploy key"), build pack **Dockerfile** (no Docker Compose: `docker-compose.yml` es solo de desarrollo), puerto expuesto 3000 **sin port mappings**. La verificación de salud es la del Dockerfile (`/api/salud`).
- **Variables de entorno** (15 por app; los valores secretos están solo en Coolify y en el gestor):
  - `SITIO_URL` y `SITIO_INDEXABLE`: las únicas con **Build time** encendido, porque la app las lee al compilar.
  - `BETTER_AUTH_URL`, `DUENO_INICIAL_USUARIO`, `DUENO_INICIAL_NOMBRE`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_BUCKET_PRIVADO`, `S3_URL_PUBLICA`.
  - Secretas: `DATABASE_URL` (la URL interna de la base de **su** entorno), `BETTER_AUTH_SECRET` (**distinto** en cada entorno), `ORIGEN_CLOUDFLARE_SECRETO` (con el proxy de Cloudflare, distinto en cada entorno; guía, paso 3b), `DUENO_INICIAL_CONTRASENA`, `S3_ACCESS_KEY_ID` y `S3_SECRET_ACCESS_KEY` (token `toctar-app`).
  - En todas: Runtime encendido e **Interpolation apagado** (si no, un `$` en un secreto se reemplaza sin avisar).
  - Producción: `DUENO_INICIAL_USUARIO=yerko.tejerina`. Convención de usuarios: `nombre.apellido`, en minúsculas, sin tildes ni ñ.
- **Source commit availability** (Advanced → Build & deploy): **Runtime only**, por decisión del 05/11/2026. **Para el futuro:** pasarla a **Available during build** en las dos apps. Así el aviso de versión nueva del panel (pedido 39) usa el commit y no avisa cuando se recompila el mismo código (un redeploy manual o un cambio de variable). Mientras tanto usa la fecha de la compilación y avisa también en esos casos, sin romper nada. Para comprobarlo después: `https://pruebas.toctardetailing.com/api/version` muestra el commit en lugar de una fecha.
- **Bases:** PostgreSQL 18 (`postgres:18-alpine`), **privadas** (sin acceso público ni port mappings). `btree_gist` viene en la imagen y la activan las migraciones.
- **Respaldos:** almacenamiento S3 `toctar-respaldos` (bucket del mismo nombre, token de respaldos).

| Base | Cuándo | Dónde | Retención |
|---|---|---|---|
| `toctar-db-produccion` | Todos los días, `0 4 * * *` UTC (0:00 en Bolivia) | R2 y servidor | R2: 30 copias, 30 días, 5 GB · servidor: 7 copias, 7 días, 2 GB · aviso si pasan 26 h sin respaldo |
| `toctar-db-pruebas` | Domingos, `0 4 * * 0` UTC | Solo servidor | 4 copias, 30 días, 1 GB |

  El primer respaldo de producción (24/10) llegó a R2. **Pendiente:** probar una restauración cuando haya datos reales.
- **Limpieza de Docker:** diaria, `0 5 * * *` UTC (1:00 en Bolivia). **Conserva** los volúmenes (ahí están los datos de las bases), las redes y las imágenes retenidas (para el rollback).

### Errores de la primera vez (para no repetirlos)
- **"Permission denied (publickey)" al desplegar:** la app se creó con "Private repository / Deploy key" en vez de la GitHub App. No se puede cambiar después: se rehízo eligiendo **GitHub App → `toctar-github`**.
- **El escaneo automático elige "Docker Compose"** porque encuentra `docker-compose.yml`. Siempre hay que cambiarlo a **Dockerfile**.
- **Coolify agregó `www.` solo al dominio de pruebas**, y Traefik respondía con su certificado de fábrica (`TRAEFIK DEFAULT CERT`) y un 503. Se dejó el dominio sin www y se volvió a desplegar (las etiquetas de Traefik se regeneran al desplegar).
- Los textos grises de los formularios (`3000:5432`, `--cap-add SYS_ADMIN`, `/api/v3`, `php artisan migrate`) son **ejemplos**, no valores.

## GitHub (24/10/2026)

`main` y `develop` están protegidas: exigen Pull Request (sin revisores obligatorios, porque hay un solo desarrollador), también para el dueño del repositorio, y prohíben el push forzado y el borrado. Un push directo a `main` publicaría en producción.

Desde el 25/10 también exigen que pase el CI de GitHub Actions (**Verificar**, **E2E** y **Secretos**), y el despliegue lo pide GitHub Actions después de las pruebas: el Auto Deploy de Coolify está apagado en las dos apps. Ver `ci-cd.md`.

## Cloudflare R2: fotos, datos de clientes y respaldos

Configurado el 23/10/2026 en la cuenta de Cloudflare del negocio (`toctartarija@gmail.com`). YankoSoft entra con su cuenta personal como **Super Administrator**; al entregar el sistema, el dueño lo puede bajar a **Administrator** (sigue manejando DNS y R2, pero no la facturación ni los miembros).

- **Plan:** R2 gratuito (10 GB al mes, sin costo por descargas). La tarjeta registrada es **provisoriamente la de YankoSoft**: se cambia a la del dueño.
- **Account ID:** `7b3b2188fdc6c23bfdb4cc84e28745f6` (no es secreto). Endpoint para `S3_ENDPOINT`: `https://7b3b2188fdc6c23bfdb4cc84e28745f6.r2.cloudflarestorage.com`.
- **Buckets**, todos con ubicación sugerida **Eastern North America (ENAM)**, la región de Cloudflare más cercana a Bolivia, y clase **Standard**:

| Bucket | Para qué | Acceso público |
|---|---|---|
| `toctar-fotos` | Fotos del sitio, producción | Dominio `fotos.toctardetailing.com` (**pendiente**: necesita el dominio en Cloudflare) |
| `toctar-fotos-pruebas` | Fotos del sitio, pruebas | Dominio `fotos-pruebas.toctardetailing.com` (**pendiente**) |
| `toctar-privado` | Datos de clientes, producción: reclamos, cotizaciones, órdenes y comprobantes | **Nunca.** Sin CORS (pedido 23) |
| `toctar-privado-pruebas` | Datos de clientes, pruebas | **Nunca.** Sin CORS (pedido 23) |
| `toctar-respaldos` | Copias de la base de datos | **Nunca** |

- **Tokens** (Account API tokens, sin vencimiento), con su Access Key ID y Secret guardados **solo en el gestor de contraseñas**:
  - `toctar-app`: Object Read & Write sobre los 4 buckets de fotos y privados. Va en `S3_ACCESS_KEY_ID` y `S3_SECRET_ACCESS_KEY` de las dos apps.
  - `toctar-respaldos`: Object Read & Write solo sobre `toctar-respaldos`. Va en el almacenamiento S3 de Coolify, para los respaldos.
- **Si un token se filtra:** se borra en R2 → Manage API tokens, se crea otro igual y se actualizan las variables en Coolify.

## Mantenimiento

- **Actualizaciones de seguridad:** se instalan solas todos los días (unattended-upgrades), pero **no reinician** el servidor. Una vez al mes, o cuando avise la consola, entrar y revisar:
  ```bash
  cat /var/run/reboot-required 2>/dev/null && echo "hay que reiniciar"
  ```
  Si hay que reiniciar, hacerlo en un horario sin uso (de noche en Bolivia): `reboot`.
- **Espacio en disco:** `df -h /`. Con Docker, limpiar imágenes viejas desde Coolify o con `docker system prune` (con cuidado: no borrar volúmenes).
- **Quién intentó entrar:** `fail2ban-client status sshd`.
- **Costo:** la factura llega todos los meses a la cuenta del negocio. Hetzner acumula los montos menores a 10 hasta pasarlo; desde el 1/10/2026 cambió las fechas de facturación de todos sus clientes.

## Cargar los datos de demostración en pruebas (16/11/2026)

Para que el dueño pruebe la Entrega 2 en `pruebas.<dominio>` con clientes, órdenes y fotos de ejemplo. El script (`scripts/datos-demo.mjs`) solo corre sobre una base **sin clientes ni trabajos**, para no pisar datos de verdad. Lo corre el desarrollador desde su PC, con su llave SSH y las claves de R2 de pruebas, que nunca pasan por un chat ni por el repositorio.

1. **Vaciar la base de pruebas.** Borra todo lo de pruebas, también el usuario dueño: la app lo vuelve a crear al arrancar, con `DUENO_INICIAL_*` de Coolify. Por SSH en el servidor:
   - `docker ps --format "{{.Names}}" | grep -i postgres` muestra el contenedor de la base de pruebas. Es el que Coolify asocia a `toctar-pruebas`, **nunca el de producción**.
   - `docker exec -it <contenedor> psql -U <usuario> -d <base> -c "drop schema public cascade; create schema public; drop schema if exists drizzle cascade;"`. El usuario y la base son los del `DATABASE_URL` de la app de pruebas en Coolify.
2. **Coolify, `toctar-pruebas` → Restart.** Al arrancar aplica las migraciones y crea el dueño. Comprobar que `/api/salud` responde y que se puede ingresar.
3. **Abrir un túnel a esa base**, desde la PC, en otra ventana que queda abierta:
   - la IP interna del contenedor: `docker inspect -f "{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}" <contenedor>`, en el servidor;
   - `ssh -N -L 15432:<IP interna>:5432 <usuario>@<servidor>`.
4. **Un `.env.pruebas` en la PC.** Está fuera de Git por `.env*`. Lleva:
   - `DATABASE_URL`: el de la app de pruebas, cambiando el host y el puerto por `localhost:15432`;
   - las `S3_*`: las de R2 de **pruebas**, desde el gestor de contraseñas;
   - las `DUENO_INICIAL_*` de pruebas.
5. **Cargar:** `node --env-file=.env.pruebas scripts/datos-demo.mjs`. Toma las fotos de `material/fotos-demo`. Si la base tiene clientes, se niega y no toca nada.
6. **Coolify, `toctar-pruebas` → Restart otra vez:** el sitio guarda en caché los servicios y la galería, y el script escribe directo en la base.
7. **Cerrar el túnel y borrar `.env.pruebas`.**

Para volver a empezar, se repite desde el paso 1.

## Lentitud del 02/12/2026

**Qué pasó:** el cliente usaba el panel y, cerca de las 10:20 y de las 11:20, las pantallas (y el sitio) tardaban 10 s o
más o no cargaban; al crear una cotización le salió "Algo salió mal". Al desarrollador le pasaba lo mismo con wifi y
datos de una misma empresa; a alguien con otra empresa le cargaba. Ya había pasado en pruebas el 17/11.

**Qué se descartó, con datos:**

- **El servidor:** 39 días sin reiniciarse, la app sin reinicios desde su despliegue, memoria y disco libres (el swap es
  casi todo de Docker y Coolify, no de la app), sin tareas a esas horas (`journalctl`), CPU y disco planos en los
  gráficos de Hetzner y ningún error en el registro de la app.
- **La conexión de Cloudflare al servidor como corte:** en Cloudflare (Analytics → Origen), 100 % de alcance del origen
  y 0 fallos de conexión; 0 errores 5xx a esas horas.

**Qué se encontró:** con la nube naranja el viaje tiene dos tramos (la empresa de internet → Cloudflare en Río o
Santiago → el servidor en Alemania). Ese día, lo que pasaba por Río (GIG) tardaba el doble que lo de Santiago (SCL), y
entre las 10 y las 12 abrir la conexión de Cloudflare al servidor se triplicó (hasta 1,4 s). Cloudflare reintenta solo:
esos pedidos figuran como correctos, pero llegan tarde. Hubo 17 pedidos cortados por el navegador (499) a las 10:00.

**Qué se hizo:**

- **Producción en nube gris** (`toctardetailing.com` y `www`, "Solo DNS") y el firewall abierto en 80 y 443. Pruebas,
  Coolify y las fotos siguen en naranja: el mismo servidor por los dos caminos sirve de comparación. **Volver atrás:**
  nube naranja en los dos registros, esperar 5 minutos y borrar las dos reglas "Any" del firewall.
- **Un medidor dentro del servidor:** cada 30 s anota cuánto tarda la portada y `/api/salud` desde el propio servidor,
  en `/root/medicion-toctar.log`. Si el cliente avisa una hora, se mira con `grep "T14:2" /root/medicion-toctar.log`
  (la hora en UTC). Para pararlo: `pkill -f medicion-toctar`.
- **En la app:** si la red se corta al guardar, el formulario se queda con lo escrito y dice "Se cortó la conexión y puede
  que no se haya guardado…" (si se cortó después de guardar, sí quedó: hay que revisar antes de repetir) (antes, la pantalla de error lo borraba); y la pantalla de error del panel, si la causa fue la red, lo dice.
  Las fotos y el video del sitio se guardan con caché de un año (su nombre nunca se repite).

**Al medir desde la PC del desarrollador:** apagar WARP (la app 1.1.1.1). Cerrar la ventana no lo apaga: su servicio
sigue y la conexión va por Cloudflare. Se comprueba en `https://pruebas.toctardetailing.com/cdn-cgi/trace`
(`warp=off`).

**Lo que sigue:** si con la nube gris no vuelve a pasar, el culpable era el camino por Cloudflare y se arma **Cloudflare
Tunnel** (el servidor se conecta a Cloudflare en Frankfurt y el tráfico va por su red), para recuperar su protección
sin ese tramo. Si vuelve a pasar igual, el problema es la empresa de internet, y la salida es acercar el servidor
(EE. UU. o Brasil), a decidir con el dueño.

## Lo que falta

- [ ] Verificación en dos pasos en Coolify (YankoSoft) e invitar al dueño en **Team**.
- [ ] **Antes de publicar** (RNF-06): probar una restauración de la base y de las fotos, y anotarla aquí.
- [ ] Día de la publicación: comprobar que `www` redirija y UptimeRobot (cuenta del negocio con avisos también a YankoSoft; monitor de producción).
- [ ] Reunión con el dueño: sus dos pasos (Cloudflare y Hetzner), su tarjeta en las tres cuentas, decidir los backups de Hetzner y la hoja de entrega con el acceso de emergencia (consola web de Hetzner → Reset root password).

Cada cosa que se instale se anota aquí, con su fecha.
