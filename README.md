# SCOSIE · Sistema de Control y Organización de Servicios e Instalaciones Eléctricas

Prototipo web de gestión para una empresa de **instalaciones eléctricas de baja tensión**. Concentra en un solo lugar las obras y sus clientes, la asistencia diaria del personal de campo, el inventario y préstamo de herramientas, la flotilla de vehículos y el consumo de materiales.

Es un proyecto académico de la materia **Base de Datos**: el foco está en el modelo relacional (llaves foráneas, vistas, procedimiento almacenado, transacciones) y en una API REST que lo explota desde una interfaz web responsive.

---

## Contenido

1. [Roles y módulos](#roles-y-módulos)
2. [Stack y arquitectura](#stack-y-arquitectura)
3. [Modelo de datos](#modelo-de-datos)
4. [Reglas de negocio](#reglas-de-negocio)
5. [Instalación en Windows](#instalación-en-windows)
6. [API](#api)
7. [Limitaciones conocidas](#limitaciones-conocidas)
8. [Trabajo futuro](#trabajo-futuro)

---

## Roles y módulos

### Para quién es

- **Jefatura y administración de oficina:** registran obras y clientes, dan de alta, editan y dan de baja al personal, controlan herramientas, vehículos y materiales, y revisan el avance del día en el dashboard.
- **Personal de campo (electricistas):** registran su entrada y salida, y consultan la obra que les toca y las herramientas que tienen a su cargo.

### Roles

El rol se guarda en `USUARIOS.rol`. Los trabajadores que se registran desde la aplicación siempre quedan como `Personal`: lo fuerza el procedimiento almacenado `RegistrarTrabajador`.

| Rol | Qué ve |
|---|---|
| `JefeAdmin` | Todas las pantallas: Panel General, Mi Asistencia (con la pestaña *Monitor general*), Dashboard, Obras, Clientes, Personal, Herramientas, Materiales y Vehículos. |
| `Admin` | Lo mismo que `JefeAdmin`. Hoy ambos roles tienen los mismos permisos en la aplicación. |
| `Personal` | Solo **Panel General** (sus obras asignadas y las herramientas que tiene prestadas) y **Mi Asistencia** (registrar entrada y salida, historial y métricas del mes). Si intenta abrir otra pantalla, se le regresa al inicio de sesión. |

Los permisos por pantalla están en `PERMISOS` de `public/js/session.js`. Ver [Limitaciones conocidas](#limitaciones-conocidas): solo se aplican en el navegador.

### Módulos

| Módulo | Pantalla | Qué hace |
|---|---|---|
| Inicio de sesión | `index.html` | Entrada con teléfono y contraseña. |
| Panel General | `panel.html` | Jefes: asistencia del día, obras con personal, herramientas sin devolver. Personal: sus obras asignadas y las herramientas que tiene prestadas (desde `Vista_Mis_Asignaciones`). |
| Mi Asistencia | `asistencia.html` | Registro de entrada y salida, obra asignada hoy, historial y horas del mes. Los jefes tienen además el monitor general de asistencia. |
| Dashboard | `dashboard.html` | Totales, presupuesto por obra, asistencia de la última semana, materiales más usados en el mes, herramientas por estado, actividad reciente y préstamos sin devolver. |
| Obras | `obras.html` | CRUD de obras, cierre de obra (estado `Terminada`) y expediente con cuadrilla, materiales y préstamos de cada obra. |
| Clientes | `clientes.html` | CRUD de clientes, con acceso directo a sus obras. |
| Personal | `personal.html` | Alta de trabajadores (procedimiento `RegistrarTrabajador`); lista con búsqueda y filtro Activos / Bajas / Todos; edición, restablecer contraseña, baja lógica y reactivación de las cuentas `Personal`. |
| Herramientas | `herramientas.html` | CRUD del inventario, préstamo y devolución. |
| Vehículos | `vehiculos.html` | CRUD de la flotilla y asignación de vehículo por día. |
| Materiales | `materiales.html` | CRUD del catálogo, registro de uso en obra y usos recientes. |

En el menú aparecen como **Próximamente**, sin enlace, *Bitácoras y Evidencias*, *Dictámenes Eléctricos*, *Reportes y Estadísticas* y *Configuración*.

---

## Stack y arquitectura

| Capa | Tecnología |
|---|---|
| Base de datos | MySQL 8 (base `ControlObrasSIE`) |
| Servidor | Node.js + Express 4, acceso con `mysql2` (pool de conexiones, consultas con callbacks y parámetros `?`) |
| Frontend | HTML + JavaScript vanilla con ES modules, Tailwind CSS por CDN (tokens en `public/js/tailwind.config.js`) |

No hay frameworks de frontend, ORM ni paso de compilación: Express sirve la carpeta `public/` tal cual y expone la API JSON en `/api`.

```mermaid
flowchart LR
    subgraph Navegador
        P["Pantallas HTML<br/>public/*.html"]
        J["Un módulo JS por pantalla<br/>public/js/pages/*.js"]
        A["Cliente HTTP<br/>public/js/api.js"]
        P --> J --> A
    end
    subgraph Servidor["Node.js + Express (server.js)"]
        S["Archivos estáticos<br/>express.static('public')"]
        R["API REST /api/*<br/>validación + respuestas JSON"]
        T["transaccion()<br/>beginTransaction / commit / rollback"]
        POOL["Pool de conexiones mysql2<br/>database/db.js"]
        R --> T
        R --> POOL
        T --> POOL
    end
    subgraph BD["MySQL 8 · ControlObrasSIE"]
        TB["12 tablas"]
        V["3 vistas"]
        PR["Procedimiento RegistrarTrabajador"]
    end
    A -- "fetch JSON" --> R
    P -. "GET de páginas" .-> S
    POOL -- "SQL con parámetros ?" --> TB
    POOL --> V
    POOL -- "CALL" --> PR
```

Todas las respuestas de la API tienen la forma `{ success, data }` cuando salen bien o `{ success: false, message }` cuando hay un error. `api.js` las convierte en `{ ok, data, error, status }` para las pantallas.

### Estructura de carpetas

```
SIE/
├── server.js                  # Servidor Express: rutas de la API, validación y transacciones
├── package.json
├── database/
│   ├── creacion.sql           # Esquema: tablas, vistas, usuarios de MySQL, datos iniciales y procedimiento
│   ├── datos_prueba.sql       # Datos de demostración (se cargan después de creacion.sql)
│   └── db.js                  # Pool de conexiones mysql2
├── public/
│   ├── *.html                 # Una página por pantalla (index, panel, asistencia, dashboard, obras, ...)
│   ├── css/app.css            # Estilos propios (layout, tablas, accesibilidad)
│   ├── assets/                # Ícono e ilustración de obra
│   └── js/
│       ├── api.js             # Única puerta de entrada al servidor (fetch)
│       ├── layout.js          # Menú lateral y barra superior comunes
│       ├── session.js         # Sesión en sessionStorage y permisos por rol
│       ├── utils.js           # Escapado de HTML, fechas locales, etiquetas, avisos y diálogo de confirmación
│       ├── tailwind.config.js # Tokens de diseño (colores, tipografía, espaciado)
│       └── pages/             # Un archivo por pantalla
```

---

## Modelo de datos

Diagrama generado a partir de `database/creacion.sql`. Las llaves foráneas que no forman parte de una llave primaria admiten `NULL` en el esquema; por eso esas relaciones aparecen como "cero o uno" del lado de la tabla padre.

```mermaid
erDiagram
    CLIENTES |o--o{ OBRAS : "encarga"
    USUARIOS |o--o{ ASISTENCIA_DIARIA : "registra"
    USUARIOS ||--o{ ASIGNACION_OBRAS : "es asignado"
    OBRAS ||--o{ ASIGNACION_OBRAS : "recibe personal"
    HERRAMIENTAS |o--o{ PRESTAMO_HERRAMIENTAS : "se presta en"
    OBRAS |o--o{ PRESTAMO_HERRAMIENTAS : "para"
    USUARIOS |o--o{ PRESTAMO_HERRAMIENTAS : "recibe"
    OBRAS |o--o{ USO_MATERIALES : "consume"
    MATERIALES |o--o{ USO_MATERIALES : "se usa en"
    VEHICULOS |o--o{ ASIGNACION_VEHICULOS : "se asigna en"
    USUARIOS |o--o{ ASIGNACION_VEHICULOS : "maneja"
    OBRAS |o--o{ ASIGNACION_VEHICULOS : "destino"
    OBRAS |o--o{ BITACORAS : "documenta"
    USUARIOS |o--o{ BITACORAS : "escribe"

    CLIENTES {
        INT id_cliente PK
        VARCHAR nombre "150, NOT NULL"
        VARCHAR telefono "20"
        VARCHAR rfc "15"
        VARCHAR giro_comercial "100"
    }
    USUARIOS {
        INT id_usuario PK
        VARCHAR nombre "150, NOT NULL"
        VARCHAR telefono UK "20, UNIQUE (usuario de login)"
        VARCHAR contacto_emergencia "150"
        BOOLEAN sabe_manejar "DEFAULT FALSE"
        VARCHAR password "255, NOT NULL"
        VARCHAR rol "50, NOT NULL"
        BOOLEAN activo "NOT NULL DEFAULT TRUE (baja lógica)"
        DATE fecha_baja "NULL mientras está activo"
    }
    MATERIALES {
        INT id_material PK
        VARCHAR nombre "150, NOT NULL"
        TEXT descripcion
        VARCHAR unidad_medida "20"
    }
    HERRAMIENTAS {
        INT id_herramienta PK
        VARCHAR nombre "150, NOT NULL"
        VARCHAR numero_serie "50"
        VARCHAR estado "50"
    }
    VEHICULOS {
        INT id_vehiculo PK
        VARCHAR placas "20, NOT NULL"
        VARCHAR modelo "100"
        VARCHAR estado "50"
    }
    OBRAS {
        INT id_obra PK
        VARCHAR nombre "150, NOT NULL"
        TEXT direccion
        DECIMAL presupuesto "10,2"
        DATE fecha_inicio
        VARCHAR estado "50"
        INT id_cliente FK
    }
    ASISTENCIA_DIARIA {
        INT id_asistencia PK
        INT id_usuario FK
        DATE fecha "NOT NULL"
        TIME hora_entrada
        TIME hora_salida
        VARCHAR ubicacion "255"
    }
    ASIGNACION_OBRAS {
        INT id_usuario PK, FK
        INT id_obra PK, FK
        DATE fecha PK
    }
    PRESTAMO_HERRAMIENTAS {
        INT id_prestamo PK
        INT id_herramienta FK
        INT id_obra FK
        INT id_usuario FK
        DATE fecha_prestamo
        DATE fecha_devolucion
    }
    USO_MATERIALES {
        INT id_uso_material PK
        INT id_obra FK
        INT id_material FK
        DECIMAL cantidad "10,2 NOT NULL"
        DATE fecha
    }
    ASIGNACION_VEHICULOS {
        INT id_asig_vehiculo PK
        INT id_vehiculo FK
        INT id_usuario FK
        INT id_obra FK
        DATE fecha
    }
    BITACORAS {
        INT id_bitacora PK
        INT id_obra FK
        INT id_usuario FK
        DATE fecha "NOT NULL"
        TEXT comentarios
        VARCHAR url_foto "255"
        BOOLEAN sincronizado_notion "DEFAULT FALSE"
    }
```

Ninguna llave foránea tiene `ON DELETE CASCADE`: MySQL rechaza borrar un registro que tiene historial, y la API traduce ese rechazo a un **409** (ver [Reglas de negocio](#reglas-de-negocio)).

Los usuarios **nunca se borran**: no existe ningún `DELETE` sobre `USUARIOS`. Dar de baja a un trabajador es una **baja lógica** (`activo = FALSE` y `fecha_baja` con la fecha del día), así que su asistencia, sus préstamos y sus asignaciones pasadas siguen apuntando a él.

### Vistas

| Vista | Para quién | Qué entrega | La usa |
|---|---|---|---|
| `Vista_Mis_Asignaciones` | Personal | Obras asignadas a cada trabajador de rol `Personal` (fecha, obra, dirección) y las herramientas que tiene prestadas para esa obra (solo préstamos sin devolver: `fecha_devolucion IS NULL`). | `GET /api/trabajador/asignaciones` (Panel y Mi Asistencia) |
| `Vista_Control_Asistencia_Admin` | Administración | Cada asistencia con el empleado, horas, ubicación, la obra asignada ese día y el vehículo asignado ese día. | `GET /api/jefe/asistencia-obras` (Panel, Dashboard y Monitor general) |
| `Vista_Dictamenes_Jefe` | Jefatura | Clientes con sus obras, presupuesto, estado y bitácoras. | Ninguna pantalla todavía (bitácoras no implementadas). |

Las vistas **no filtran por `activo`**: son historial, y un trabajador dado de baja debe seguir apareciendo con su nombre en la asistencia de días pasados. `Vista_Mis_Asignaciones` tampoco lo necesita, porque quien está dado de baja ya no puede iniciar sesión para consultarla.

### Procedimiento almacenado

`RegistrarTrabajador(nombre, telefono, contacto_emergencia, sabe_manejar, password)` inserta en `USUARIOS` y **fuerza `rol = 'Personal'`** desde la base de datos, para que nadie pueda darse de alta como jefe desde la aplicación. Lo usa `POST /api/registrar`.

### Usuarios de MySQL

`creacion.sql` crea tres cuentas de base de datos con permisos distintos: `jefe_app` (SELECT/INSERT/UPDATE/DELETE), `admin_app` (todos los privilegios sobre `ControlObrasSIE`) y `trabajador_app` (SELECT sobre `Vista_Mis_Asignaciones`; INSERT en asistencia, bitácoras, préstamos y uso de materiales; UPDATE en préstamos). La aplicación se conecta siempre con `admin_app` (`database/db.js`).

---

## Reglas de negocio

**Validación en el servidor.** El alta y la edición de trabajadores y los módulos de Obras, Clientes, Herramientas, Préstamos, Vehículos, Asignaciones de vehículo, Materiales y Uso de materiales pasan por un validador común (`validarDatos` en `server.js`). Revisa campos obligatorios, tipos, largos máximos según `creacion.sql`, fechas reales (rechaza `2026-02-30`), decimales dentro de `DECIMAL(10,2)` y listas cerradas de estados. Cualquier error responde **400** con un mensaje claro. Algunos ejemplos:

- **Obra:** nombre de al menos 5 caracteres; estado `Cotizada`, `En Proceso` o `Terminada`. Para cerrar una obra se cambia su estado a `Terminada`.
- **Cliente:** RFC con formato mexicano; teléfono solo con dígitos y `+ ( ) -`.
- **Vehículo:** las placas se guardan en mayúsculas y no se pueden repetir (409).
- **Uso de material:** cantidad mayor que 0 (mínimo 0.01) y fecha que no sea futura.
- **Alta de trabajador:** nombre de al menos 3 caracteres, teléfono de 10 dígitos y contraseña de al menos 6 caracteres (sin recortar espacios). El teléfono es el usuario para iniciar sesión, por eso `USUARIOS.telefono` es `UNIQUE`: si ya existe, MySQL responde `ER_DUP_ENTRY` y la API contesta **409** "Ese teléfono ya está registrado."

Las rutas originales de inicio de sesión y asistencia **no** usan este validador (ver [API](#api)), pero sí revisan que la cuenta esté activa (ver la regla siguiente).

**Edición y baja lógica de trabajadores.** Solo se editan, se dan de baja y se reactivan cuentas con rol `Personal`. Las de `JefeAdmin` y `Admin` aparecen en la lista sin botones, y la API responde **403** si se intenta sobre ellas.

- **Editar** (`PUT /api/personal/:id`): nombre, teléfono, contacto de emergencia y si sabe manejar, con las mismas reglas que el alta. **El rol no se edita.** El teléfono sigue siendo `UNIQUE`: si otra persona ya lo usa, responde **409** "Ese teléfono ya está registrado."
- **Restablecer contraseña** (`PUT /api/personal/:id/password`): el jefe pone una contraseña nueva de al menos 6 caracteres, sin recortar espacios, igual que en el alta. Tiene su propio botón y su propio formulario, separado de "Editar".
- **Editar o cambiar la contraseña de alguien dado de baja** responde **409** "El trabajador está dado de baja. Reactívalo primero para editarlo." La regla vive en el servidor, no solo en la pantalla.
- **Dar de baja** (`PUT /api/personal/:id/baja`) se hace en **una transacción** que aparta al usuario con `SELECT … FOR UPDATE`:
  - Si tiene herramientas sin devolver (`fecha_devolucion IS NULL`), responde **409** "Tiene herramientas sin devolver: <nombres>." y no cambia nada.
  - Si ya estaba de baja, responde **409**.
  - Si no, borra sus asignaciones de obra y de vehículo **posteriores a hoy** (`fecha > CURDATE()`); las de hoy y las pasadas son historial y se quedan. Después marca `activo = FALSE` y `fecha_baja = CURDATE()`. La respuesta dice cuántas asignaciones futuras se quitaron, y la pantalla lo muestra.
- **Reactivar** (`PUT /api/personal/:id/reactivar`) pone `activo = TRUE` y `fecha_baja = NULL`. Responde **409** si ya estaba activo.

Un trabajador dado de baja:
- no puede iniciar sesión: **403** "Tu cuenta está dada de baja. Contacta a la administración.";
- no puede registrar entrada ni salida (**403**);
- no aparece en los selects de préstamos ni de asignación de vehículo, porque `GET /api/personal` devuelve por omisión solo activos. Si se manda su id, la API rechaza el alta con **400**. Préstamos y asignaciones leen al usuario con `LOCK IN SHARE MODE`, así que un alta que coincide con una baja espera a que la baja termine;
- **sí** sigue apareciendo con su nombre en el historial: asistencias, actividad reciente, expediente de obra y préstamos pasados;
- no cuenta en la plantilla: `GET /api/personal/resumen` y los KPIs del dashboard solo cuentan activos.

**Préstamo y devolución de herramientas, en transacción.** `POST /api/prestamos` y `PUT /api/prestamos/:id/devolver` hacen todos sus pasos dentro de una transacción (`pool.getConnection` + `beginTransaction`). Si un paso falla, se hace `rollback` y no queda nada a medias.

- Al prestar, la herramienta se lee con `SELECT … FOR UPDATE`. Así, si dos personas la prestan al mismo tiempo, la segunda espera y la encuentra ya `Prestada` (responde 409).
- Solo se presta una herramienta `Disponible`, a un trabajador que exista y para una obra que no esté `Terminada`.
- Al prestar se inserta el préstamo con la fecha de hoy y la herramienta pasa a `Prestada`.
- Al devolver se pone `fecha_devolucion` y la herramienta vuelve a `Disponible`. Un préstamo ya devuelto responde 409.

**`Prestada` solo cambia con un préstamo o una devolución.** Una herramienta nueva solo puede registrarse como `Disponible` o `Dañada`. Al editarla (también en transacción con `FOR UPDATE`) no se le puede poner `Prestada` a mano (400). Si tiene un préstamo abierto, tampoco se le puede quitar (409): primero hay que registrar la devolución. Así el inventario y los préstamos nunca se contradicen.

**Asignación de vehículos** (`POST /api/asignaciones-vehiculo`, en transacción):
- Un vehículo `En taller` no se puede asignar (409).
- El conductor debe tener `sabe_manejar = 1` (400).
- La obra no puede estar `Terminada` (400).
- Un mismo vehículo **sí** puede ir a varias obras el mismo día (por ejemplo, la obra A en la mañana y la B en la tarde).
- Un trabajador solo puede manejar **un** vehículo por día: puede llevar el mismo vehículo a otra obra, pero no otro vehículo (409).
- Se rechaza el duplicado exacto: mismo vehículo, misma obra y misma fecha (409).

**Borrado con historial = 409, sin cascada.** Si MySQL responde `ER_ROW_IS_REFERENCED_2`, la API contesta **409** con el motivo según la tabla que lo impide. Por ejemplo: "No se puede eliminar: tiene préstamos registrados", "…tiene obras registradas" o "…tiene asignaciones de personal registradas". Si se envía un id relacionado que no existe (`ER_NO_REFERENCED_ROW_2`), responde **400**.

**Fechas locales.** `mysql2` está configurado con `dateStrings: true`, así que las fechas viajan como `"AAAA-MM-DD"` y el frontend las interpreta como fecha local (`aFecha` en `utils.js`). Así el día no se recorre por la diferencia con UTC.

**Seguridad básica de la API.** Todas las consultas usan parámetros `?`; ningún valor se concatena en el SQL. En el navegador, todo dato se escapa antes de insertarse en el HTML (`html` y `escapeHTML` en `utils.js`).

---

## Instalación en Windows

Probado con **MySQL Server 8.0** y **Node.js 24** en Windows 11.

### 1. Requisitos

- [MySQL Server 8](https://dev.mysql.com/downloads/mysql/), con el cliente `mysql.exe` (normalmente en `C:\Program Files\MySQL\MySQL Server 8.0\bin`).
- [Node.js](https://nodejs.org/) con npm.
- Acceso a internet en el navegador: Tailwind y las fuentes se cargan desde CDN.

### 2. Crear la base de datos (como `root`)

> **Si ya tienes la base instalada**, primero bórrala. `creacion.sql` falla si las tablas ya existen. Los usuarios de MySQL usan `IF NOT EXISTS`, así que no se duplican.
>
> ```bat
> "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p -e "DROP DATABASE IF EXISTS ControlObrasSIE;"
> ```

`creacion.sql` crea la base `ControlObrasSIE`, las tablas, las vistas, el procedimiento, dos cuentas iniciales y **tres usuarios de MySQL con sus permisos** (`CREATE USER` y `GRANT`). Por eso hay que ejecutarlo con `root` (o con una cuenta que tenga permiso de crear usuarios).

Abre **Símbolo del sistema (cmd)** en la carpeta del proyecto. En PowerShell el operador `<` no funciona igual.

```bat
cd C:\ruta\a\SIE
"C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p --default-character-set=utf8mb4 < database\creacion.sql
```

> `--default-character-set=utf8mb4` es importante: sin él, el cliente de Windows puede guardar mal los acentos y la ñ.

### 3. Cargar los datos de prueba

`datos_prueba.sql` se ejecuta **una sola vez, después de `creacion.sql`**, sobre la base recién creada. No duplica las dos cuentas que ya inserta `creacion.sql`. Sus fechas son relativas a `CURDATE()`, así que siempre hay datos de hoy y de los días anteriores.

```bat
"C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p --default-character-set=utf8mb4 < database\datos_prueba.sql
```

### 4. Instalar dependencias y arrancar

```bat
npm install
npm start
```

La consola debe mostrar `Servidor en http://localhost:3000`. Abre esa dirección en el navegador. La conexión a MySQL está en `database/db.js` (usuario `admin_app`, base `ControlObrasSIE`, `localhost`).

### 5. Credenciales de prueba

Se inicia sesión con **teléfono** y **contraseña**.

| Rol | Nombre | Teléfono | Contraseña | Viene de |
|---|---|---|---|---|
| `JefeAdmin` | Nataly Jacobo | `4433702199` | `hash_password_jefe` | `creacion.sql` |
| `Admin` | Admin Oficina | `4432997158` | `hash_password_admin` | `creacion.sql` |
| `Personal` | Carlos Mendoza Ruiz (sabe manejar) | `4430000001` | `carlos123` | `datos_prueba.sql` |
| `Personal` | Roberto Gómez López | `4430000002` | `roberto123` | `datos_prueba.sql` |
| `Personal` | Mauricio López Torres (sabe manejar) | `4430000003` | `mauricio123` | `datos_prueba.sql` |
| `Personal` | Alberto Pérez Castro | `4430000004` | `alberto123` | `datos_prueba.sql` |
| `Personal` | Javier Ramírez Ortiz (**dado de baja**) | `4430000005` | `javier123` | `datos_prueba.sql` |

> Javier está dado de baja a propósito: al iniciar sesión con sus datos, la API responde **403** y la pantalla muestra "Tu cuenta está dada de baja. Contacta a la administración." Se puede reactivar desde **Personal → Bajas**.

> Las contraseñas de las cuentas gerenciales son literalmente el texto `hash_password_jefe` y `hash_password_admin`. No son hashes: el esquema guarda las contraseñas en texto plano (ver [Limitaciones conocidas](#limitaciones-conocidas)).

**Escenario de los datos de prueba:**
- Clientes y obras: 3 clientes y 4 obras (2 `En Proceso`, 1 `Terminada` y 1 `Cotizada`).
- Personal: Carlos y Roberto trabajan en la obra 1; Mauricio y Alberto, en la obra 2.
- Asistencia de hoy: Carlos, Roberto y Mauricio registraron entrada y aún no salida. Alberto no se ha presentado.
- Carlos maneja la camioneta 1 todos los días y tiene un multímetro prestado.
- Javier trabajó en la obra 1 hace 7 y 6 días (usó el megóhmetro y lo devolvió) y se le dio de baja hace 5 días. No inicia sesión ni aparece en los formularios, pero sigue en la cuadrilla de la obra 1, en el historial de préstamos y en la actividad reciente.
- Hay además 3 materiales con 4 usos registrados y 4 herramientas (una `Dañada`).

---

## API

Base: `http://localhost:3000/api`. Todas las rutas responden JSON y pueden responder **500** si falla la base de datos. Una ruta inexistente bajo `/api` responde **404**, y un cuerpo con JSON mal formado responde **400**.

### Sesión y personal

| Método | Ruta | Descripción | Respuestas |
|---|---|---|---|
| POST | `/api/login` | Inicia sesión con `{ telefono, password }`; regresa `{ id_usuario, nombre, rol }`. | 200, 401, 403 (cuenta dada de baja) |
| POST | `/api/registrar` | Alta de trabajador `{ nombre, telefono, contacto, sabe_manejar, password }` con el procedimiento `RegistrarTrabajador` (rol `Personal`). | 201, 400, 409 (teléfono ya registrado) |
| GET | `/api/personal[?estado=activos\|bajas\|todos]` | Lista de usuarios, sin contraseñas, con `activo` y `fecha_baja`. Por omisión, solo activos. | 200, 400 |
| GET | `/api/personal/resumen` | Usuarios **activos**: total, cuántos saben manejar y conteo por rol (`por_rol`). | 200 |
| GET | `/api/personal/:id` | Un usuario, sin contraseña. | 200, 400, 404 |
| PUT | `/api/personal/:id` | Edita `{ nombre, telefono, contacto, sabe_manejar }` de una cuenta `Personal` activa. | 200, 400, 403, 404, 409 (teléfono repetido o dado de baja) |
| PUT | `/api/personal/:id/password` | Pone una contraseña nueva `{ password }` a una cuenta `Personal` activa. | 200, 400, 403, 404, 409 (dado de baja) |
| PUT | `/api/personal/:id/baja` | Baja lógica en transacción: quita las asignaciones posteriores a hoy y marca `activo = FALSE`. | 200, 400, 403, 404, 409 (herramientas sin devolver o ya de baja) |
| PUT | `/api/personal/:id/reactivar` | Reactiva una cuenta dada de baja. | 200, 400, 403, 404, 409 (ya activo) |

### Asistencia

| Método | Ruta | Descripción | Respuestas |
|---|---|---|---|
| GET | `/api/asistencia/hoy?id_usuario=N` | Entrada y salida de hoy del trabajador (vacías si aún no registra). | 200 |
| GET | `/api/asistencia/historial?id_usuario=N` | Últimos 15 registros de asistencia, con la obra asignada ese día. | 200 |
| POST | `/api/asistencia/entrada` | Registra la entrada de hoy `{ id_usuario, ubicacion }`. | 200, 400 (ya registró entrada hoy o el usuario no existe), 403 (dado de baja) |
| POST | `/api/asistencia/salida` | Registra la salida de hoy `{ id_usuario }`. | 200, 400 (no hay entrada abierta o el usuario no existe), 403 (dado de baja) |
| GET | `/api/jefe/asistencia-obras` | Últimas 50 asistencias de todos (vista `Vista_Control_Asistencia_Admin`). | 200 |
| GET | `/api/trabajador/asignaciones[?id_usuario=N]` | Obras asignadas y herramientas prestadas (vista `Vista_Mis_Asignaciones`). | 200 |

### Clientes

| Método | Ruta | Descripción | Respuestas |
|---|---|---|---|
| GET | `/api/clientes` | Lista de clientes con su número de obras (`total_obras`). | 200 |
| GET | `/api/clientes/:id` | Un cliente. | 200, 400, 404 |
| POST | `/api/clientes` | Crea un cliente `{ nombre, telefono, rfc, giro_comercial }`. | 201, 400 |
| PUT | `/api/clientes/:id` | Actualiza un cliente. | 200, 400, 404 |
| DELETE | `/api/clientes/:id` | Elimina un cliente sin obras. | 200, 400, 404, 409 |

### Obras

| Método | Ruta | Descripción | Respuestas |
|---|---|---|---|
| GET | `/api/obras` | Lista de obras con el nombre del cliente, `personal_asignado` y `materiales_registrados`. | 200 |
| GET | `/api/obras/:id` | Una obra. | 200, 400, 404 |
| GET | `/api/obras/:id/cuadrilla` | Trabajadores asignados a la obra: días asignado, primera y última fecha, y si está asignado hoy. | 200, 400, 404 |
| POST | `/api/obras` | Crea una obra `{ nombre, id_cliente, direccion, presupuesto, fecha_inicio, estado }`. | 201, 400 |
| PUT | `/api/obras/:id` | Actualiza una obra (también para cerrarla con `estado: 'Terminada'`). | 200, 400, 404 |
| DELETE | `/api/obras/:id` | Elimina una obra sin historial. | 200, 400, 404, 409 |

### Herramientas y préstamos

| Método | Ruta | Descripción | Respuestas |
|---|---|---|---|
| GET | `/api/herramientas` | Inventario; si una herramienta está prestada, incluye a quién, en qué obra y desde cuándo. | 200 |
| GET | `/api/herramientas/:id` | Una herramienta. | 200, 400, 404 |
| POST | `/api/herramientas` | Crea una herramienta `{ nombre, numero_serie, estado }` (no `Prestada`). | 201, 400 |
| PUT | `/api/herramientas/:id` | Actualiza una herramienta (transacción; reglas de `Prestada`). | 200, 400, 404, 409 |
| DELETE | `/api/herramientas/:id` | Elimina una herramienta sin préstamos. | 200, 400, 404, 409 |
| GET | `/api/prestamos[?id_obra=N]` | Últimos 50 préstamos (abiertos primero), opcionalmente solo de una obra. | 200, 400 |
| GET | `/api/prestamos/abiertos` | Préstamos sin devolver. | 200 |
| POST | `/api/prestamos` | Presta `{ id_herramienta, id_usuario, id_obra }` (transacción con `FOR UPDATE`). El trabajador debe estar activo. | 201, 400, 404, 409 |
| PUT | `/api/prestamos/:id/devolver` | Registra la devolución (transacción). | 200, 400, 404, 409 |

### Vehículos

| Método | Ruta | Descripción | Respuestas |
|---|---|---|---|
| GET | `/api/vehiculos` | Flotilla. | 200 |
| GET | `/api/vehiculos/:id` | Un vehículo. | 200, 400, 404 |
| POST | `/api/vehiculos` | Crea un vehículo `{ placas, modelo, estado }`. | 201, 400, 409 (placas repetidas) |
| PUT | `/api/vehiculos/:id` | Actualiza un vehículo. | 200, 400, 404, 409 |
| DELETE | `/api/vehiculos/:id` | Elimina un vehículo sin asignaciones. | 200, 400, 404, 409 |
| GET | `/api/asignaciones-vehiculo[?fecha=AAAA-MM-DD]` | Asignaciones de un día (hoy si no se indica fecha). | 200, 400 |
| POST | `/api/asignaciones-vehiculo` | Asigna `{ id_vehiculo, id_usuario, id_obra, fecha }` (transacción). El conductor debe estar activo. | 201, 400, 409 |
| DELETE | `/api/asignaciones-vehiculo/:id` | Quita una asignación. | 200, 400, 404 |

### Materiales

| Método | Ruta | Descripción | Respuestas |
|---|---|---|---|
| GET | `/api/materiales` | Catálogo con número de usos y cantidad total usada. | 200 |
| GET | `/api/materiales/:id` | Un material. | 200, 400, 404 |
| GET | `/api/materiales/consumo-mes` | Suma de `cantidad` por material en el mes actual (los 10 primeros). | 200 |
| POST | `/api/materiales` | Crea un material `{ nombre, descripcion, unidad_medida }`. | 201, 400 |
| PUT | `/api/materiales/:id` | Actualiza un material. | 200, 400, 404 |
| DELETE | `/api/materiales/:id` | Elimina un material que nunca se usó. | 200, 400, 404, 409 |
| GET | `/api/uso-materiales[?id_obra=N]` | Últimos 50 usos, opcionalmente solo de una obra. | 200, 400 |
| POST | `/api/uso-materiales` | Registra un uso `{ id_obra, id_material, cantidad, fecha }`. | 201, 400 |
| DELETE | `/api/uso-materiales/:id` | Borra un uso registrado por error. | 200, 400, 404 |

### Dashboard

| Método | Ruta | Descripción | Respuestas |
|---|---|---|---|
| GET | `/api/actividad-reciente` | Últimos 10 eventos `{ tipo, descripcion, fecha }`: préstamos, devoluciones, usos de material y entradas de asistencia (`UNION ALL`, máximo 3 por tipo). | 200 |

---

## Limitaciones conocidas

Es un prototipo académico. Estas son sus limitaciones reales y cómo se resolverían en un sistema en producción:

| Limitación | Cómo se resolvería en producción |
|---|---|
| Las contraseñas se guardan en **texto plano** en `USUARIOS.password`, y el login las compara directamente en SQL. | Guardar solo un hash con sal (bcrypt o argon2) y compararlo en el servidor; forzar el cambio de las contraseñas iniciales. |
| Las **credenciales de MySQL están escritas en `database/db.js`**. | Leerlas de variables de entorno o de un gestor de secretos, y no versionarlas. |
| Los **roles solo se validan en el frontend** (`session.js` oculta pantallas). La API no exige sesión: cualquiera que conozca las rutas puede llamarlas. | Emitir una sesión firmada al iniciar sesión (cookie `HttpOnly` o JWT) y verificar el rol en un middleware de Express en cada ruta. |
| **No hay pruebas automatizadas** en el repositorio. Se probó a mano con `curl` y con un navegador. | Pruebas de API con un framework como Jest + Supertest contra una base de pruebas, pruebas de interfaz con Playwright, y ejecución en CI en cada cambio. |
| **Asignar un vehículo no cambia su estado** (`Disponible` / `En uso` / `En taller` se cambia a mano). | Calcular "en uso" a partir de las asignaciones del día, o actualizar el estado dentro de la misma transacción de la asignación. |
| En la **actividad reciente, el orden dentro del mismo día es aproximado**: préstamos y usos de material solo guardan la fecha, sin hora. | Agregar `creado_en DATETIME DEFAULT CURRENT_TIMESTAMP` a `PRESTAMO_HERRAMIENTAS` y `USO_MATERIALES` y ordenar por esa columna. |
| La **ubicación de la asistencia es la obra asignada** ese día, no la posición real del trabajador. | Pedir la geolocalización del dispositivo al registrar la entrada (con consentimiento) y validarla contra la dirección de la obra. |
| Las **listas de los formularios** (trabajadores y obras) se cargan **una sola vez** por página; un registro creado en otra pestaña no aparece hasta recargar. | Volver a pedirlas al abrir cada formulario, o invalidarlas cuando cambien los datos. |
| Una **sesión ya abierta no se cierra al dar de baja al trabajador**, porque la API no maneja sesiones: la pestaña que ya tenía abierta sigue mostrando sus pantallas hasta que cierre sesión (aunque el servidor ya rechaza su asistencia y no puede volver a entrar). | Sesiones o JWT validados en cada petición, revisando `activo` en un middleware de Express. |
| La **cuadrilla de cada obra (`ASIGNACION_OBRAS`) se carga desde la BD** (`datos_prueba.sql`): no hay pantalla ni ruta para asignar personal a una obra. | Pantalla de planeación con alta y baja de asignaciones, con las mismas reglas que los vehículos (obra no terminada, trabajador activo). |
| **Bitácoras con fotos e integración con Notion: no implementadas.** La tabla `BITACORAS` existe, pero no hay pantalla ni API; `sincronizado_notion` es un campo reservado. | Pantalla de bitácoras con carga de fotos a almacenamiento de objetos (guardar solo la URL en `url_foto`) y un proceso en segundo plano que sincronice con la API de Notion y marque `sincronizado_notion`. |

---

## Trabajo futuro

Los siguientes pasos naturales son cerrar las brechas de seguridad: contraseñas con hash, credenciales en variables de entorno y validación de sesión y rol en el servidor. También agregar pruebas automatizadas que recorran los mismos flujos que hoy se prueban a mano. Después, completar los módulos marcados como *Próximamente*: bitácoras con evidencia fotográfica (y, si se mantiene, la sincronización con Notion), dictámenes eléctricos a partir de `Vista_Dictamenes_Jefe` y reportes por obra y por periodo. Finalmente, sumar marcas de tiempo (`creado_en`) a los movimientos para tener un historial ordenado y auditable.
