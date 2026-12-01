// ===================================================================
// HERRAMIENTAS QUE NECESITA EL PROGRAMA
// ===================================================================
const express = require('express'); // Herramienta para crear el servidor web y recibir peticiones
const path = require('path');       // Herramienta para encontrar carpetas y archivos en la computadora
const db = require('./database/db'); // Archivo que conecta este programa con la base de datos

// ===================================================================
// PREPARACIÓN DEL SERVIDOR
// ===================================================================
const app = express(); // Enciende la base del servidor

app.use(express.json()); // Permite entender los datos que envían los formularios de la página
app.use(express.static(path.join(__dirname, 'public'))); // Muestra al usuario las pantallas de la carpeta 'public'

// Regresa la fecha de hoy según el reloj de esta computadora (ejemplo: "2026-11-30").
// No se usa toISOString() porque esa da la fecha en hora UTC y en México ya sería "mañana" desde las 6 p. m.
function fechaLocalHoy() {
    const d = new Date();
    const dos = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

// ===================================================================
// AYUDANTES PARA REVISAR DATOS Y RESPONDER ERRORES
// ===================================================================

// Revisa los datos de un formulario contra una lista de reglas (obligatorio, tipo, largo máximo, etc.).
// Si algo está mal regresa { error: "mensaje claro" }; si todo está bien regresa { datos } ya limpios.
// Tipos: 'texto', 'entero' (id mayor a 0), 'decimal', 'fecha' (AAAA-MM-DD), 'opcion' (de una lista fija)
// y 'booleano' (true/false o 1/0; se guarda como 1/0).
// Opción sinRecortar: no quita los espacios del inicio y del final (para contraseñas).
function validarDatos(entrada, reglas) {
    const datos = {};
    for (const [campo, r] of Object.entries(reglas)) {
        let valor = (entrada || {})[campo];
        if (typeof valor === 'string' && !r.sinRecortar) valor = valor.trim();

        // Campo vacío: error si es obligatorio; si no, se guarda como NULL
        if (valor === undefined || valor === null || valor === '') {
            if (r.requerido) return { error: `El campo "${r.etiqueta}" es obligatorio.` };
            datos[campo] = null;
            continue;
        }

        if (r.tipo === 'texto') {
            if (typeof valor !== 'string') return { error: `El campo "${r.etiqueta}" debe ser texto.` };
            if (r.min && valor.length < r.min) return { error: `El campo "${r.etiqueta}" debe tener al menos ${r.min} caracteres.` };
            if (r.max && valor.length > r.max) return { error: `El campo "${r.etiqueta}" admite máximo ${r.max} caracteres.` };
        } else if (r.tipo === 'entero') {
            valor = Number(valor);
            if (!Number.isInteger(valor) || valor < 1) return { error: `El campo "${r.etiqueta}" no es válido.` };
        } else if (r.tipo === 'decimal') {
            valor = Number(valor);
            if (!Number.isFinite(valor)) return { error: `El campo "${r.etiqueta}" debe ser un número.` };
            // Se redondea a 2 decimales ANTES de revisar, igual que lo guardará DECIMAL(10,2) (así 0.004 cuenta como 0)
            valor = Math.round(valor * 100) / 100;
            if (r.mayorQueCero && valor <= 0) return { error: `El campo "${r.etiqueta}" debe ser mayor que 0 (mínimo 0.01).` };
            if (valor < 0) return { error: `El campo "${r.etiqueta}" no puede ser negativo.` };
            // DECIMAL(10,2) admite hasta 99,999,999.99
            if (valor > 99999999.99) return { error: `El campo "${r.etiqueta}" es demasiado grande (máximo 99,999,999.99).` };
        } else if (r.tipo === 'fecha') {
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(valor));
            const d = m && new Date(+m[1], +m[2] - 1, +m[3]);
            // Revisa que la fecha exista de verdad (por ejemplo, rechaza 2026-02-30)
            if (!d || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) {
                return { error: `El campo "${r.etiqueta}" debe ser una fecha válida (AAAA-MM-DD).` };
            }
        } else if (r.tipo === 'booleano') {
            if (![true, false, 1, 0, '1', '0', 'true', 'false'].includes(valor)) return { error: `El campo "${r.etiqueta}" debe ser sí o no.` };
            valor = [true, 1, '1', 'true'].includes(valor) ? 1 : 0;
        } else if (r.tipo === 'opcion') {
            if (!r.opciones.includes(valor)) return { error: `El campo "${r.etiqueta}" debe ser uno de: ${r.opciones.join(', ')}.` };
        }
        datos[campo] = valor;
    }
    return { datos };
}

// Lee el número de registro que viene en la dirección (ejemplo: /api/obras/7 -> 7). Si no es un número válido regresa null.
function leerId(req) {
    const id = Number(req.params.id);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// Frases para explicar en qué tabla tiene historial un registro que no se puede borrar
const HISTORIAL_POR_TABLA = {
    obras: 'tiene obras registradas',
    asignacion_obras: 'tiene asignaciones de personal registradas',
    prestamo_herramientas: 'tiene préstamos registrados',
    uso_materiales: 'tiene usos de material registrados',
    asignacion_vehiculos: 'tiene asignaciones de vehículo registradas',
    bitacoras: 'tiene bitácoras registradas',
};

// Responde los errores de la base de datos con el código correcto:
// - 409 si se quiere borrar algo que tiene historial (no se borra en cascada)
// - 400 si se manda un id relacionado que no existe (por ejemplo, un cliente borrado)
// - 500 para cualquier otro problema
function responderErrorBD(res, err, accion) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
        // El mensaje de MySQL dice qué tabla tiene el historial: "(`basededatos`.`tabla`, CONSTRAINT ..."
        const tabla = (/\.`(\w+)`, CONSTRAINT/.exec(err.sqlMessage || '') || [])[1] || '';
        const motivo = HISTORIAL_POR_TABLA[tabla.toLowerCase()] || 'tiene historial relacionado';
        return res.status(409).json({ success: false, message: `No se puede eliminar: ${motivo}.` });
    }
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
        return res.status(400).json({ success: false, message: 'Uno de los registros seleccionados ya no existe. Actualiza la página e intenta de nuevo.' });
    }
    console.error(`Error al ${accion}:`, err.code, err.sqlMessage);
    return res.status(500).json({ success: false, message: `Error al ${accion}.` });
}

// Error "esperado" dentro de una transacción (por ejemplo, la herramienta ya está prestada).
// Lleva el código HTTP con el que se debe responder.
class ErrorNegocio extends Error {
    constructor(status, message) { super(message); this.status = status; }
}

// Ejecuta varios pasos en la base de datos como UNA sola operación (transacción):
// o se guardan todos los cambios, o no se guarda ninguno.
// - pasos: función async que recibe q(sql, params) para hacer consultas con la misma conexión.
// - Si pasos lanza un ErrorNegocio, se deshace todo y se responde con su código y mensaje.
// - Si algo falla en MySQL, se deshace todo y se responde con responderErrorBD.
function transaccion(res, accion, pasos, alTerminar) {
    db.getConnection((errCon, con) => {
        if (errCon) return responderErrorBD(res, errCon, accion);

        // Convierte con.query (que usa callbacks) en una promesa para poder escribir los pasos en orden
        const q = (sql, params = []) => new Promise((ok, falla) => {
            con.query(sql, params, (err, resultado) => (err ? falla(err) : ok(resultado)));
        });

        con.beginTransaction(async (errInicio) => {
            if (errInicio) { con.release(); return responderErrorBD(res, errInicio, accion); }
            try {
                const resultado = await pasos(q);
                await new Promise((ok, falla) => con.commit((err) => (err ? falla(err) : ok())));
                con.release();
                alTerminar(resultado);
            } catch (err) {
                con.rollback(() => {
                    con.release();
                    if (err instanceof ErrorNegocio) return res.status(err.status).json({ success: false, message: err.message });
                    responderErrorBD(res, err, accion);
                });
            }
        });
    });
}

// ===================================================================
// ACCIONES QUE PUEDE HACER EL SISTEMA
// ===================================================================

// --- ENTRADA Y REGISTRO DE USUARIOS ---

// Mensaje para quien fue dado de baja (baja lógica: USUARIOS.activo = FALSE)
const MENSAJE_CUENTA_BAJA = 'Tu cuenta está dada de baja. Contacta a la administración.';

// Paso previo para las rutas de asistencia: revisa que el usuario (req.body.id_usuario) exista
// y que no esté dado de baja. Si todo está bien, deja pasar a la ruta con next().
function soloUsuarioActivo(req, res, next) {
    db.query("SELECT activo FROM USUARIOS WHERE id_usuario = ?", [(req.body || {}).id_usuario], (err, filas) => {
        if (err) return responderErrorBD(res, err, 'revisar al usuario');
        if (filas.length === 0) return res.status(400).json({ success: false, message: 'El usuario no existe.' });
        if (!filas[0].activo) return res.status(403).json({ success: false, message: MENSAJE_CUENTA_BAJA });
        next();
    });
}

// Revisa si el teléfono y contraseña coinciden para dejar entrar al usuario
app.post('/api/login', (req, res) => {
    const { telefono, password } = req.body;
    const query = "SELECT id_usuario, nombre, rol, activo FROM USUARIOS WHERE telefono = ? AND password = ?";
    
    db.query(query, [telefono, password], (err, results) => {
        if (err) return res.status(500).json({ success: false, message: "Error interno" });
        if (results.length === 0) return res.status(401).json({ success: false, message: "Datos incorrectos" });
        // Baja lógica: los datos son correctos, pero la cuenta ya no puede entrar
        const { activo, ...usuario } = results[0];
        if (!activo) return res.status(403).json({ success: false, message: MENSAJE_CUENTA_BAJA });
        res.json({ success: true, user: usuario });
    });
});

// Reglas del alta de trabajador: las mismas que revisa el formulario de personal.html
// (columnas de USUARIOS en creacion.sql; el teléfono es su usuario para iniciar sesión)
const REGLAS_TRABAJADOR = {
    nombre:       { etiqueta: 'Nombre completo', tipo: 'texto', requerido: true, min: 3, max: 150 },
    telefono:     { etiqueta: 'Teléfono', tipo: 'texto', requerido: true, max: 20 },
    contacto:     { etiqueta: 'Contacto de emergencia', tipo: 'texto', max: 150 },
    sabe_manejar: { etiqueta: 'Sabe manejar', tipo: 'booleano' },
    password:     { etiqueta: 'Contraseña', tipo: 'texto', requerido: true, min: 6, max: 255, sinRecortar: true },
};

// Guarda los datos de un trabajador nuevo en la base de datos.
// El procedimiento RegistrarTrabajador le asigna siempre el rol 'Personal'.
app.post('/api/registrar', (req, res) => {
    const v = validarDatos(req.body, REGLAS_TRABAJADOR);
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { nombre, telefono, contacto, sabe_manejar, password } = v.datos;
    if (!/^\d{10}$/.test(telefono)) return res.status(400).json({ success: false, message: 'El teléfono debe tener 10 dígitos.' });
    const query = "CALL RegistrarTrabajador(?, ?, ?, ?, ?)";

    db.query(query, [nombre, telefono, contacto, sabe_manejar || 0, password], (err) => {
        // USUARIOS.telefono es UNIQUE: si el teléfono ya existe, MySQL responde ER_DUP_ENTRY
        if (err && err.code === 'ER_DUP_ENTRY') return res.status(409).json({ success: false, message: 'Ese teléfono ya está registrado.' });
        if (err) return responderErrorBD(res, err, 'registrar al trabajador');
        res.status(201).json({ success: true, message: 'Trabajador registrado exitosamente.' });
    });
});

// --- CONSULTAS PARA JEFES Y TRABAJADORES ---

// Muestra al jefe las últimas 50 asistencias de todos los trabajadores
app.get('/api/jefe/asistencia-obras', (req, res) => {
    db.query("SELECT * FROM Vista_Control_Asistencia_Admin ORDER BY fecha DESC LIMIT 50", (err, results) => {
        if (err) return res.status(500).json({ success: false, message: "Error al consultar base de datos" });
        res.json({ success: true, data: results });
    });
});

// Muestra las obras o tareas asignadas a un trabajador en específico (o a todos si no se indica cuál)
app.get('/api/trabajador/asignaciones', (req, res) => {
    const { id_usuario } = req.query;
    let query = "SELECT * FROM Vista_Mis_Asignaciones";
    let params = [];
    
    if (id_usuario) {
        query += " WHERE id_usuario = ?";
        params.push(id_usuario);
    }
    
    db.query(query, params, (err, results) => {
        if (err) return res.status(500).json({ success: false });
        res.json({ success: true, data: results });
    });
});

// --- LISTAS DE INFORMACIÓN GENERAL ---

// --- CLIENTES (alta, consulta, cambios y baja) ---

// Reglas que debe cumplir un cliente, según la tabla CLIENTES de creacion.sql
const REGLAS_CLIENTE = {
    nombre:         { etiqueta: 'Nombre o razón social', tipo: 'texto', requerido: true, max: 150 },
    telefono:       { etiqueta: 'Teléfono', tipo: 'texto', max: 20 },
    rfc:            { etiqueta: 'RFC', tipo: 'texto', max: 15 },
    giro_comercial: { etiqueta: 'Giro comercial', tipo: 'texto', max: 100 },
};

// Consulta base de clientes: incluye cuántas obras tiene cada uno
const SELECT_CLIENTES = `
    SELECT c.id_cliente, c.nombre, c.telefono, c.rfc, c.giro_comercial,
           (SELECT COUNT(*) FROM OBRAS o WHERE o.id_cliente = c.id_cliente) AS total_obras
    FROM CLIENTES c
`;

// Revisa los datos de un cliente y deja el RFC en mayúsculas
function validarCliente(body) {
    const v = validarDatos(body, REGLAS_CLIENTE);
    if (v.error) return v;
    if (v.datos.rfc) {
        v.datos.rfc = v.datos.rfc.toUpperCase();
        // RFC mexicano: 3 o 4 letras, 6 números de fecha y 3 caracteres de homoclave
        if (!/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(v.datos.rfc)) return { error: 'El RFC no tiene un formato válido (ejemplo: ABC123456XY1).' };
    }
    if (v.datos.telefono && !/^[0-9 +()-]+$/.test(v.datos.telefono)) return { error: 'El teléfono solo puede llevar números, espacios y los signos + ( ) -.' };
    return v;
}

// Entrega la lista completa de clientes, ordenada por nombre
app.get('/api/clientes', (req, res) => {
    db.query(`${SELECT_CLIENTES} ORDER BY c.nombre`, (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar los clientes');
        res.json({ success: true, data: results });
    });
});

// Entrega los datos de un solo cliente
app.get('/api/clientes/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del cliente no es válido.' });
    db.query(`${SELECT_CLIENTES} WHERE c.id_cliente = ?`, [id], (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar el cliente');
        if (results.length === 0) return res.status(404).json({ success: false, message: 'El cliente no existe.' });
        res.json({ success: true, data: results[0] });
    });
});

// Guarda un cliente nuevo
app.post('/api/clientes', (req, res) => {
    const v = validarCliente(req.body);
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { nombre, telefono, rfc, giro_comercial } = v.datos;
    const query = "INSERT INTO CLIENTES (nombre, telefono, rfc, giro_comercial) VALUES (?, ?, ?, ?)";
    db.query(query, [nombre, telefono, rfc, giro_comercial], (err, result) => {
        if (err) return responderErrorBD(res, err, 'guardar el cliente');
        res.status(201).json({ success: true, message: 'Cliente registrado.', data: { id_cliente: result.insertId } });
    });
});

// Cambia los datos de un cliente que ya existe
app.put('/api/clientes/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del cliente no es válido.' });
    const v = validarCliente(req.body);
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { nombre, telefono, rfc, giro_comercial } = v.datos;
    const query = "UPDATE CLIENTES SET nombre = ?, telefono = ?, rfc = ?, giro_comercial = ? WHERE id_cliente = ?";
    db.query(query, [nombre, telefono, rfc, giro_comercial, id], (err, result) => {
        if (err) return responderErrorBD(res, err, 'actualizar el cliente');
        if (result.affectedRows === 0) return res.status(404).json({ success: false, message: 'El cliente no existe.' });
        res.json({ success: true, message: 'Cliente actualizado.' });
    });
});

// Borra un cliente (solo si no tiene obras registradas)
app.delete('/api/clientes/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del cliente no es válido.' });
    db.query("DELETE FROM CLIENTES WHERE id_cliente = ?", [id], (err, result) => {
        if (err) return responderErrorBD(res, err, 'eliminar el cliente');
        if (result.affectedRows === 0) return res.status(404).json({ success: false, message: 'El cliente no existe.' });
        res.json({ success: true, message: 'Cliente eliminado.' });
    });
});

// --- OBRAS (alta, consulta, cambios, cierre y baja) ---

// Estados que puede tener una obra. Para cerrar una obra se cambia su estado a 'Terminada'.
const ESTADOS_OBRA = ['Cotizada', 'En Proceso', 'Terminada'];

// Reglas que debe cumplir una obra, según la tabla OBRAS de creacion.sql
const REGLAS_OBRA = {
    nombre:       { etiqueta: 'Nombre de la obra', tipo: 'texto', requerido: true, min: 5, max: 150 },
    id_cliente:   { etiqueta: 'Cliente', tipo: 'entero', requerido: true },
    direccion:    { etiqueta: 'Dirección', tipo: 'texto', max: 65535 },
    presupuesto:  { etiqueta: 'Presupuesto', tipo: 'decimal' },
    fecha_inicio: { etiqueta: 'Fecha de inicio', tipo: 'fecha' },
    estado:       { etiqueta: 'Estado', tipo: 'opcion', requerido: true, opciones: ESTADOS_OBRA },
};

// Consulta base de obras: el nombre del cliente, cuántas personas distintas han sido asignadas
// y cuántos registros de material tiene cada obra
const SELECT_OBRAS = `
    SELECT o.id_obra, o.nombre, o.direccion, o.presupuesto, o.fecha_inicio, o.estado, o.id_cliente,
           c.nombre AS cliente,
           (SELECT COUNT(DISTINCT ao.id_usuario) FROM ASIGNACION_OBRAS ao WHERE ao.id_obra = o.id_obra) AS personal_asignado,
           (SELECT COUNT(*) FROM USO_MATERIALES um WHERE um.id_obra = o.id_obra) AS materiales_registrados
    FROM OBRAS o
    LEFT JOIN CLIENTES c ON o.id_cliente = c.id_cliente
`;

// Entrega la lista de obras junto con el nombre del cliente dueño de cada obra
app.get('/api/obras', (req, res) => {
    db.query(`${SELECT_OBRAS} ORDER BY o.id_obra DESC`, (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar las obras');
        res.json({ success: true, data: results });
    });
});

// Entrega los datos de una sola obra
app.get('/api/obras/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id de la obra no es válido.' });
    db.query(`${SELECT_OBRAS} WHERE o.id_obra = ?`, [id], (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar la obra');
        if (results.length === 0) return res.status(404).json({ success: false, message: 'La obra no existe.' });
        res.json({ success: true, data: results[0] });
    });
});

// Entrega la cuadrilla de una obra: cada trabajador que ha sido asignado (ASIGNACION_OBRAS),
// cuántos días lo ha estado, su primera y última fecha, y si está asignado hoy
app.get('/api/obras/:id/cuadrilla', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id de la obra no es válido.' });
    db.query("SELECT id_obra FROM OBRAS WHERE id_obra = ?", [id], (errObra, obra) => {
        if (errObra) return responderErrorBD(res, errObra, 'consultar la cuadrilla');
        if (obra.length === 0) return res.status(404).json({ success: false, message: 'La obra no existe.' });
        const query = `
            SELECT u.id_usuario, u.nombre, u.telefono,
                   COUNT(*) AS dias_asignado, MIN(ao.fecha) AS primera_fecha, MAX(ao.fecha) AS ultima_fecha,
                   CAST(MAX(ao.fecha = CURDATE()) AS UNSIGNED) AS asignado_hoy
            FROM ASIGNACION_OBRAS ao
            JOIN USUARIOS u ON ao.id_usuario = u.id_usuario
            WHERE ao.id_obra = ?
            GROUP BY u.id_usuario, u.nombre, u.telefono
            ORDER BY asignado_hoy DESC, ultima_fecha DESC, u.nombre
        `;
        db.query(query, [id], (err, results) => {
            if (err) return responderErrorBD(res, err, 'consultar la cuadrilla');
            res.json({ success: true, data: results });
        });
    });
});

// Guarda una obra nueva
app.post('/api/obras', (req, res) => {
    const v = validarDatos(req.body, REGLAS_OBRA);
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { nombre, direccion, presupuesto, fecha_inicio, estado, id_cliente } = v.datos;
    const query = "INSERT INTO OBRAS (nombre, direccion, presupuesto, fecha_inicio, estado, id_cliente) VALUES (?, ?, ?, ?, ?, ?)";
    db.query(query, [nombre, direccion, presupuesto, fecha_inicio, estado, id_cliente], (err, result) => {
        if (err) return responderErrorBD(res, err, 'guardar la obra');
        res.status(201).json({ success: true, message: 'Obra registrada.', data: { id_obra: result.insertId } });
    });
});

// Cambia los datos de una obra que ya existe (también sirve para cerrarla con estado 'Terminada')
app.put('/api/obras/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id de la obra no es válido.' });
    const v = validarDatos(req.body, REGLAS_OBRA);
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { nombre, direccion, presupuesto, fecha_inicio, estado, id_cliente } = v.datos;
    const query = `UPDATE OBRAS SET nombre = ?, direccion = ?, presupuesto = ?, fecha_inicio = ?, estado = ?, id_cliente = ?
                   WHERE id_obra = ?`;
    db.query(query, [nombre, direccion, presupuesto, fecha_inicio, estado, id_cliente, id], (err, result) => {
        if (err) return responderErrorBD(res, err, 'actualizar la obra');
        if (result.affectedRows === 0) return res.status(404).json({ success: false, message: 'La obra no existe.' });
        res.json({ success: true, message: 'Obra actualizada.' });
    });
});

// Borra una obra (solo si no tiene personal, préstamos, materiales, vehículos ni bitácoras registrados)
app.delete('/api/obras/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id de la obra no es válido.' });
    db.query("DELETE FROM OBRAS WHERE id_obra = ?", [id], (err, result) => {
        if (err) return responderErrorBD(res, err, 'eliminar la obra');
        if (result.affectedRows === 0) return res.status(404).json({ success: false, message: 'La obra no existe.' });
        res.json({ success: true, message: 'Obra eliminada.' });
    });
});

// Consulta base de usuarios (nunca incluye la contraseña)
const SELECT_PERSONAL = `
    SELECT id_usuario, nombre, telefono, contacto_emergencia, sabe_manejar, rol, activo, fecha_baja
    FROM USUARIOS
`;

// Filtro por estado de la lista de personal. Por omisión solo activos: así los selects de préstamos
// y asignaciones nunca ofrecen a alguien dado de baja.
const FILTRO_ESTADO_PERSONAL = {
    activos: 'WHERE activo = TRUE',
    bajas: 'WHERE activo = FALSE',
    todos: '',
};

// Entrega la lista de empleados (?estado=activos|bajas|todos; por omisión, activos)
app.get('/api/personal', (req, res) => {
    const estado = req.query.estado === undefined ? 'activos' : req.query.estado;
    if (!Object.prototype.hasOwnProperty.call(FILTRO_ESTADO_PERSONAL, estado)) {
        return res.status(400).json({ success: false, message: 'El filtro "estado" debe ser activos, bajas o todos.' });
    }
    db.query(`${SELECT_PERSONAL} ${FILTRO_ESTADO_PERSONAL[estado]} ORDER BY id_usuario`, (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar el personal');
        res.json({ success: true, data: results });
    });
});

// --- HERRAMIENTAS (alta, consulta, cambios y baja) ---

// Estados de una herramienta. 'Prestada' solo se pone y se quita con un préstamo y su devolución.
const ESTADOS_HERRAMIENTA = ['Disponible', 'Prestada', 'Dañada'];

// Reglas que debe cumplir una herramienta, según la tabla HERRAMIENTAS de creacion.sql
const REGLAS_HERRAMIENTA = {
    nombre:       { etiqueta: 'Nombre', tipo: 'texto', requerido: true, max: 150 },
    numero_serie: { etiqueta: 'Número de serie', tipo: 'texto', max: 50 },
    estado:       { etiqueta: 'Estado', tipo: 'opcion', requerido: true, opciones: ESTADOS_HERRAMIENTA },
};

// Consulta base de herramientas: si está prestada, también dice a quién, en qué obra y desde cuándo
const SELECT_HERRAMIENTAS = `
    SELECT h.id_herramienta, h.nombre, h.numero_serie, h.estado,
           p.id_prestamo, p.fecha_prestamo, u.nombre AS prestada_a, o.nombre AS obra
    FROM HERRAMIENTAS h
    LEFT JOIN PRESTAMO_HERRAMIENTAS p ON p.id_herramienta = h.id_herramienta AND p.fecha_devolucion IS NULL
    LEFT JOIN USUARIOS u ON p.id_usuario = u.id_usuario
    LEFT JOIN OBRAS o ON p.id_obra = o.id_obra
`;

// Entrega la lista de herramientas y dice si están disponibles, prestadas o dañadas
app.get('/api/herramientas', (req, res) => {
    db.query(`${SELECT_HERRAMIENTAS} ORDER BY h.nombre`, (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar las herramientas');
        res.json({ success: true, data: results });
    });
});

// Entrega los datos de una sola herramienta
app.get('/api/herramientas/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id de la herramienta no es válido.' });
    db.query(`${SELECT_HERRAMIENTAS} WHERE h.id_herramienta = ?`, [id], (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar la herramienta');
        if (results.length === 0) return res.status(404).json({ success: false, message: 'La herramienta no existe.' });
        res.json({ success: true, data: results[0] });
    });
});

// Registra una herramienta nueva (entra como Disponible o Dañada; nunca como Prestada)
app.post('/api/herramientas', (req, res) => {
    const v = validarDatos(req.body, REGLAS_HERRAMIENTA);
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { nombre, numero_serie, estado } = v.datos;
    if (estado === 'Prestada') return res.status(400).json({ success: false, message: 'Una herramienta nueva no puede registrarse como Prestada. Regístrala y después haz el préstamo.' });
    db.query("INSERT INTO HERRAMIENTAS (nombre, numero_serie, estado) VALUES (?, ?, ?)", [nombre, numero_serie, estado], (err, result) => {
        if (err) return responderErrorBD(res, err, 'guardar la herramienta');
        res.status(201).json({ success: true, message: 'Herramienta registrada.', data: { id_herramienta: result.insertId } });
    });
});

// Cambia los datos de una herramienta. El estado 'Prestada' no se puede poner ni quitar a mano:
// eso solo lo hacen el préstamo y la devolución, para que el inventario y los préstamos siempre coincidan.
app.put('/api/herramientas/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id de la herramienta no es válido.' });
    const v = validarDatos(req.body, REGLAS_HERRAMIENTA);
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { nombre, numero_serie, estado } = v.datos;

    transaccion(res, 'actualizar la herramienta', async (q) => {
        const filas = await q(`SELECT h.estado,
                                      (SELECT COUNT(*) FROM PRESTAMO_HERRAMIENTAS p WHERE p.id_herramienta = h.id_herramienta AND p.fecha_devolucion IS NULL) AS abiertos
                               FROM HERRAMIENTAS h WHERE h.id_herramienta = ? FOR UPDATE`, [id]);
        if (filas.length === 0) throw new ErrorNegocio(404, 'La herramienta no existe.');
        const prestada = filas[0].abiertos > 0;
        if (prestada && estado !== 'Prestada') throw new ErrorNegocio(409, 'La herramienta está prestada. Registra su devolución antes de cambiar el estado.');
        if (!prestada && estado === 'Prestada') throw new ErrorNegocio(400, 'Para marcarla como Prestada registra un préstamo.');
        await q("UPDATE HERRAMIENTAS SET nombre = ?, numero_serie = ?, estado = ? WHERE id_herramienta = ?", [nombre, numero_serie, estado, id]);
    }, () => res.json({ success: true, message: 'Herramienta actualizada.' }));
});

// Borra una herramienta (solo si nunca se ha prestado)
app.delete('/api/herramientas/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id de la herramienta no es válido.' });
    db.query("DELETE FROM HERRAMIENTAS WHERE id_herramienta = ?", [id], (err, result) => {
        if (err) return responderErrorBD(res, err, 'eliminar la herramienta');
        if (result.affectedRows === 0) return res.status(404).json({ success: false, message: 'La herramienta no existe.' });
        res.json({ success: true, message: 'Herramienta eliminada.' });
    });
});

// --- PRÉSTAMOS Y DEVOLUCIONES DE HERRAMIENTAS (siempre dentro de una transacción) ---

// Entrega los últimos 50 préstamos (abiertos primero, luego los más recientes).
// Si se manda ?id_obra=N, solo los de esa obra (lo usa el expediente de obra).
app.get('/api/prestamos', (req, res) => {
    let filtro = '';
    const params = [];
    if (req.query.id_obra !== undefined) {
        const idObra = Number(req.query.id_obra);
        if (!Number.isInteger(idObra) || idObra < 1) return res.status(400).json({ success: false, message: 'El id de la obra no es válido.' });
        filtro = 'WHERE p.id_obra = ?';
        params.push(idObra);
    }
    const query = `
        SELECT p.id_prestamo, p.id_herramienta, h.nombre AS herramienta, h.numero_serie,
               p.id_usuario, u.nombre AS trabajador, p.id_obra, o.nombre AS obra,
               p.fecha_prestamo, p.fecha_devolucion
        FROM PRESTAMO_HERRAMIENTAS p
        JOIN HERRAMIENTAS h ON p.id_herramienta = h.id_herramienta
        LEFT JOIN USUARIOS u ON p.id_usuario = u.id_usuario
        LEFT JOIN OBRAS o ON p.id_obra = o.id_obra
        ${filtro}
        ORDER BY (p.fecha_devolucion IS NULL) DESC, p.fecha_prestamo DESC, p.id_prestamo DESC
        LIMIT 50
    `;
    db.query(query, params, (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar los préstamos');
        res.json({ success: true, data: results });
    });
});

// Presta una herramienta a un trabajador para una obra.
// Solo se permite si la herramienta está 'Disponible'; al prestarla cambia a 'Prestada'.
app.post('/api/prestamos', (req, res) => {
    const v = validarDatos(req.body, {
        id_herramienta: { etiqueta: 'Herramienta', tipo: 'entero', requerido: true },
        id_usuario:     { etiqueta: 'Trabajador', tipo: 'entero', requerido: true },
        id_obra:        { etiqueta: 'Obra', tipo: 'entero', requerido: true },
    });
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { id_herramienta, id_usuario, id_obra } = v.datos;

    transaccion(res, 'registrar el préstamo', async (q) => {
        // FOR UPDATE "aparta" la herramienta: si dos personas la prestan al mismo tiempo, la segunda espera y ya la ve Prestada
        const herr = await q("SELECT nombre, estado FROM HERRAMIENTAS WHERE id_herramienta = ? FOR UPDATE", [id_herramienta]);
        if (herr.length === 0) throw new ErrorNegocio(404, 'La herramienta no existe.');
        if (herr[0].estado !== 'Disponible') throw new ErrorNegocio(409, `No se puede prestar: la herramienta está ${String(herr[0].estado || 'sin estado').toLowerCase()}.`);

        const obra = await q("SELECT estado FROM OBRAS WHERE id_obra = ?", [id_obra]);
        if (obra.length === 0) throw new ErrorNegocio(400, 'La obra seleccionada no existe.');
        if (obra[0].estado === 'Terminada') throw new ErrorNegocio(400, 'No se puede prestar para una obra terminada.');

        // LOCK IN SHARE MODE: si al mismo tiempo lo están dando de baja, espera a que termine y ve el dato real
        const usuario = await q("SELECT id_usuario, activo FROM USUARIOS WHERE id_usuario = ? LOCK IN SHARE MODE", [id_usuario]);
        if (usuario.length === 0) throw new ErrorNegocio(400, 'El trabajador seleccionado no existe.');
        if (!usuario[0].activo) throw new ErrorNegocio(400, 'El trabajador seleccionado está dado de baja.');

        const r = await q(`INSERT INTO PRESTAMO_HERRAMIENTAS (id_herramienta, id_obra, id_usuario, fecha_prestamo, fecha_devolucion)
                           VALUES (?, ?, ?, CURDATE(), NULL)`, [id_herramienta, id_obra, id_usuario]);
        await q("UPDATE HERRAMIENTAS SET estado = 'Prestada' WHERE id_herramienta = ?", [id_herramienta]);
        return r.insertId;
    }, (idPrestamo) => res.status(201).json({ success: true, message: 'Préstamo registrado.', data: { id_prestamo: idPrestamo } }));
});

// Registra la devolución: pone la fecha de hoy en el préstamo y regresa la herramienta a 'Disponible'
app.put('/api/prestamos/:id/devolver', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del préstamo no es válido.' });

    transaccion(res, 'registrar la devolución', async (q) => {
        const prest = await q("SELECT id_herramienta, fecha_devolucion FROM PRESTAMO_HERRAMIENTAS WHERE id_prestamo = ? FOR UPDATE", [id]);
        if (prest.length === 0) throw new ErrorNegocio(404, 'El préstamo no existe.');
        if (prest[0].fecha_devolucion) throw new ErrorNegocio(409, `Este préstamo ya se devolvió el ${prest[0].fecha_devolucion}.`);
        await q("UPDATE PRESTAMO_HERRAMIENTAS SET fecha_devolucion = CURDATE() WHERE id_prestamo = ?", [id]);
        await q("UPDATE HERRAMIENTAS SET estado = 'Disponible' WHERE id_herramienta = ?", [prest[0].id_herramienta]);
    }, () => res.json({ success: true, message: 'Devolución registrada.' }));
});

// --- VEHÍCULOS (alta, consulta, cambios y baja) ---

// Estados de un vehículo (los mismos que ya pinta el dashboard)
const ESTADOS_VEHICULO = ['Disponible', 'En uso', 'En taller'];

// Reglas que debe cumplir un vehículo, según la tabla VEHICULOS de creacion.sql
const REGLAS_VEHICULO = {
    placas: { etiqueta: 'Placas', tipo: 'texto', requerido: true, max: 20 },
    modelo: { etiqueta: 'Modelo', tipo: 'texto', max: 100 },
    estado: { etiqueta: 'Estado', tipo: 'opcion', requerido: true, opciones: ESTADOS_VEHICULO },
};

// Revisa los datos de un vehículo y deja las placas en mayúsculas
function validarVehiculo(body) {
    const v = validarDatos(body, REGLAS_VEHICULO);
    if (v.error) return v;
    v.datos.placas = v.datos.placas.toUpperCase();
    if (!/^[A-Z0-9-]+$/.test(v.datos.placas)) return { error: 'Las placas solo pueden llevar letras, números y guiones.' };
    return v;
}

// Revisa que no exista otro vehículo con las mismas placas (la tabla no lo impide por sí sola)
function placasRepetidas(placas, idActual, alTerminar) {
    db.query("SELECT id_vehiculo FROM VEHICULOS WHERE placas = ? AND id_vehiculo <> ?", [placas, idActual || 0], (err, filas) => {
        alTerminar(err, !err && filas.length > 0);
    });
}

// Entrega la lista de camionetas/autos y su estado actual
app.get('/api/vehiculos', (req, res) => {
    db.query("SELECT id_vehiculo, placas, modelo, estado FROM VEHICULOS ORDER BY placas", (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar los vehículos');
        res.json({ success: true, data: results });
    });
});

// Entrega los datos de un solo vehículo
app.get('/api/vehiculos/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del vehículo no es válido.' });
    db.query("SELECT id_vehiculo, placas, modelo, estado FROM VEHICULOS WHERE id_vehiculo = ?", [id], (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar el vehículo');
        if (results.length === 0) return res.status(404).json({ success: false, message: 'El vehículo no existe.' });
        res.json({ success: true, data: results[0] });
    });
});

// Registra un vehículo nuevo
app.post('/api/vehiculos', (req, res) => {
    const v = validarVehiculo(req.body);
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { placas, modelo, estado } = v.datos;
    placasRepetidas(placas, null, (errRep, repetidas) => {
        if (errRep) return responderErrorBD(res, errRep, 'guardar el vehículo');
        if (repetidas) return res.status(409).json({ success: false, message: `Ya existe un vehículo con las placas ${placas}.` });
        db.query("INSERT INTO VEHICULOS (placas, modelo, estado) VALUES (?, ?, ?)", [placas, modelo, estado], (err, result) => {
            if (err) return responderErrorBD(res, err, 'guardar el vehículo');
            res.status(201).json({ success: true, message: 'Vehículo registrado.', data: { id_vehiculo: result.insertId } });
        });
    });
});

// Cambia los datos de un vehículo
app.put('/api/vehiculos/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del vehículo no es válido.' });
    const v = validarVehiculo(req.body);
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { placas, modelo, estado } = v.datos;
    placasRepetidas(placas, id, (errRep, repetidas) => {
        if (errRep) return responderErrorBD(res, errRep, 'actualizar el vehículo');
        if (repetidas) return res.status(409).json({ success: false, message: `Ya existe otro vehículo con las placas ${placas}.` });
        db.query("UPDATE VEHICULOS SET placas = ?, modelo = ?, estado = ? WHERE id_vehiculo = ?", [placas, modelo, estado, id], (err, result) => {
            if (err) return responderErrorBD(res, err, 'actualizar el vehículo');
            if (result.affectedRows === 0) return res.status(404).json({ success: false, message: 'El vehículo no existe.' });
            res.json({ success: true, message: 'Vehículo actualizado.' });
        });
    });
});

// Borra un vehículo (solo si nunca se ha asignado)
app.delete('/api/vehiculos/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del vehículo no es válido.' });
    db.query("DELETE FROM VEHICULOS WHERE id_vehiculo = ?", [id], (err, result) => {
        if (err) return responderErrorBD(res, err, 'eliminar el vehículo');
        if (result.affectedRows === 0) return res.status(404).json({ success: false, message: 'El vehículo no existe.' });
        res.json({ success: true, message: 'Vehículo eliminado.' });
    });
});

// --- ASIGNACIÓN DE VEHÍCULOS (quién maneja qué vehículo, a qué obra y qué día) ---

// Entrega las asignaciones de un día (?fecha=AAAA-MM-DD; si no se indica, las de hoy)
app.get('/api/asignaciones-vehiculo', (req, res) => {
    const v = validarDatos({ fecha: req.query.fecha || fechaLocalHoy() }, { fecha: { etiqueta: 'Fecha', tipo: 'fecha', requerido: true } });
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const query = `
        SELECT av.id_asig_vehiculo, av.fecha, av.id_vehiculo, ve.placas, ve.modelo,
               av.id_usuario, u.nombre AS trabajador, av.id_obra, o.nombre AS obra
        FROM ASIGNACION_VEHICULOS av
        JOIN VEHICULOS ve ON av.id_vehiculo = ve.id_vehiculo
        LEFT JOIN USUARIOS u ON av.id_usuario = u.id_usuario
        LEFT JOIN OBRAS o ON av.id_obra = o.id_obra
        WHERE av.fecha = ?
        ORDER BY ve.placas
    `;
    db.query(query, [v.datos.fecha], (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar las asignaciones');
        res.json({ success: true, data: results });
    });
});

// Asigna un vehículo a un trabajador para una obra en una fecha.
// Reglas: el vehículo no puede estar en taller, el trabajador debe saber manejar y no puede tener otro
// vehículo ese día, y la obra no puede estar terminada.
// Un mismo vehículo SÍ puede ir a varias obras el mismo día (ej. obra A en la mañana y B en la tarde),
// pero no se acepta repetir exactamente la misma asignación (mismo vehículo, misma obra, misma fecha).
app.post('/api/asignaciones-vehiculo', (req, res) => {
    const v = validarDatos(req.body, {
        id_vehiculo: { etiqueta: 'Vehículo', tipo: 'entero', requerido: true },
        id_usuario:  { etiqueta: 'Trabajador', tipo: 'entero', requerido: true },
        id_obra:     { etiqueta: 'Obra', tipo: 'entero', requerido: true },
        fecha:       { etiqueta: 'Fecha', tipo: 'fecha', requerido: true },
    });
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { id_vehiculo, id_usuario, id_obra, fecha } = v.datos;

    transaccion(res, 'asignar el vehículo', async (q) => {
        const veh = await q("SELECT placas, estado FROM VEHICULOS WHERE id_vehiculo = ? FOR UPDATE", [id_vehiculo]);
        if (veh.length === 0) throw new ErrorNegocio(400, 'El vehículo seleccionado no existe.');
        if (veh[0].estado === 'En taller') throw new ErrorNegocio(409, `El vehículo ${veh[0].placas} está en taller y no se puede asignar.`);

        // LOCK IN SHARE MODE: si al mismo tiempo lo están dando de baja, espera a que termine y ve el dato real
        const usr = await q("SELECT nombre, sabe_manejar, activo FROM USUARIOS WHERE id_usuario = ? LOCK IN SHARE MODE", [id_usuario]);
        if (usr.length === 0) throw new ErrorNegocio(400, 'El trabajador seleccionado no existe.');
        if (!usr[0].activo) throw new ErrorNegocio(400, `${usr[0].nombre} está dado de baja y no puede recibir asignaciones.`);
        if (!usr[0].sabe_manejar) throw new ErrorNegocio(400, `${usr[0].nombre} no está registrado como conductor (no sabe manejar).`);

        const obra = await q("SELECT estado FROM OBRAS WHERE id_obra = ?", [id_obra]);
        if (obra.length === 0) throw new ErrorNegocio(400, 'La obra seleccionada no existe.');
        if (obra[0].estado === 'Terminada') throw new ErrorNegocio(400, 'No se puede asignar un vehículo a una obra terminada.');

        const repetida = await q("SELECT id_asig_vehiculo FROM ASIGNACION_VEHICULOS WHERE id_vehiculo = ? AND id_obra = ? AND fecha = ?",
            [id_vehiculo, id_obra, fecha]);
        if (repetida.length > 0) throw new ErrorNegocio(409, `El vehículo ${veh[0].placas} ya está asignado a esa obra ese día.`);

        // Un trabajador solo maneja un vehículo por día (puede ser el mismo vehículo en otra obra, pero no otro vehículo)
        const otroVehiculo = await q(`SELECT ve.placas FROM ASIGNACION_VEHICULOS av JOIN VEHICULOS ve ON av.id_vehiculo = ve.id_vehiculo
                                      WHERE av.id_usuario = ? AND av.fecha = ? AND av.id_vehiculo <> ?`, [id_usuario, fecha, id_vehiculo]);
        if (otroVehiculo.length > 0) throw new ErrorNegocio(409, `${usr[0].nombre} ya tiene asignado otro vehículo (${otroVehiculo[0].placas}) ese día.`);

        const r = await q("INSERT INTO ASIGNACION_VEHICULOS (id_vehiculo, id_usuario, id_obra, fecha) VALUES (?, ?, ?, ?)",
            [id_vehiculo, id_usuario, id_obra, fecha]);
        return r.insertId;
    }, (idAsig) => res.status(201).json({ success: true, message: 'Vehículo asignado.', data: { id_asig_vehiculo: idAsig } }));
});

// Quita una asignación de vehículo (por ejemplo, si se capturó por error)
app.delete('/api/asignaciones-vehiculo/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id de la asignación no es válido.' });
    db.query("DELETE FROM ASIGNACION_VEHICULOS WHERE id_asig_vehiculo = ?", [id], (err, result) => {
        if (err) return responderErrorBD(res, err, 'quitar la asignación');
        if (result.affectedRows === 0) return res.status(404).json({ success: false, message: 'La asignación no existe.' });
        res.json({ success: true, message: 'Asignación eliminada.' });
    });
});

// --- CONTROL DE ASISTENCIAS ---

// Revisa a qué hora entró y salió hoy un trabajador (si aún no entra, muestra los datos vacíos)
app.get('/api/asistencia/hoy', (req, res) => {
    const { id_usuario } = req.query;
    const query = "SELECT fecha, hora_entrada, hora_salida, ubicacion FROM ASISTENCIA_DIARIA WHERE id_usuario = ? AND fecha = CURDATE()";
    
    db.query(query, [id_usuario], (err, results) => {
        if (err) return res.status(500).json({ success: false });
        res.json({ 
            success: true, 
            data: results[0] || { fecha: fechaLocalHoy(), hora_entrada: null, hora_salida: null, ubicacion: null }
        });
    });
});

// Muestra los últimos 15 días de asistencia de un trabajador
app.get('/api/asistencia/historial', (req, res) => {
    const { id_usuario } = req.query;
    // La obra no se guarda en la asistencia: se busca en la asignación de ese trabajador para ese mismo día.
    // Si ese día tuvo varias obras, se juntan sus nombres en un solo texto para no repetir el día.
    const query = `
        SELECT ad.fecha, ad.hora_entrada, ad.hora_salida,
               GROUP_CONCAT(DISTINCT o.nombre ORDER BY o.nombre SEPARATOR ', ') AS obra,
               ad.ubicacion
        FROM ASISTENCIA_DIARIA ad
        LEFT JOIN ASIGNACION_OBRAS ao ON ao.id_usuario = ad.id_usuario AND ao.fecha = ad.fecha
        LEFT JOIN OBRAS o ON ao.id_obra = o.id_obra
        WHERE ad.id_usuario = ?
        GROUP BY ad.id_asistencia
        ORDER BY ad.fecha DESC
        LIMIT 15
    `;
    
    db.query(query, [id_usuario], (err, results) => {
        if (err) return res.status(500).json({ success: false });
        res.json({ success: true, data: results });
    });
});

// Guarda la hora de entrada y ubicación de un trabajador (evita que registre entrada dos veces el mismo día)
app.post('/api/asistencia/entrada', soloUsuarioActivo, (req, res) => {
    const { id_usuario, ubicacion } = req.body;
    
    // Revisa si el trabajador ya checó entrada hoy
    const checkQuery = "SELECT id_usuario FROM ASISTENCIA_DIARIA WHERE id_usuario = ? AND fecha = CURDATE()";
    db.query(checkQuery, [id_usuario], (err, results) => {
        if (err) return res.status(500).json({ success: false, message: "Error al verificar asistencia" });
        
        // Si ya tiene entrada hoy, detiene todo y le avisa que ya registró su entrada
        if (results.length > 0) {
            return res.status(400).json({ success: false, message: "Ya registraste tu entrada el día de hoy." });
        }
        
        // Si no ha checado, guarda la fecha, la hora actual y su ubicación
        const insertQuery = "INSERT INTO ASISTENCIA_DIARIA (id_usuario, fecha, hora_entrada, ubicacion) VALUES (?, CURDATE(), CURTIME(), ?)";
        db.query(insertQuery, [id_usuario, ubicacion], (insertErr) => {
            if (insertErr) return res.status(500).json({ success: false, message: "Error al registrar entrada" });
            res.json({ success: true, message: "Entrada registrada" });
        });
    });
});

// Guarda la hora de salida de un trabajador (solo si antes registró su entrada)
app.post('/api/asistencia/salida', soloUsuarioActivo, (req, res) => {
    const { id_usuario } = req.body;
    
    // Busca la asistencia de hoy que aún no tenga hora de salida y le anota la hora actual
    const query = "UPDATE ASISTENCIA_DIARIA SET hora_salida = CURTIME() WHERE id_usuario = ? AND fecha = CURDATE() AND hora_salida IS NULL";
    
    db.query(query, [id_usuario], (err, result) => {
        if (err) return res.status(500).json({ success: false, message: "Error al registrar salida" });
        
        // Si no encontró ninguna entrada abierta hoy, avisa que no puede registrar salida
        if (result.affectedRows === 0) {
            return res.status(400).json({ success: false, message: "No se encontró una entrada abierta para registrar la salida." });
        }
        
        res.json({ success: true, message: "Salida registrada" });
    });
});

// --- RESÚMENES PARA EL PANEL PRINCIPAL ---

// Cuenta cuántos trabajadores ACTIVOS hay en total y cuántos de ellos saben manejar (los dados de baja no cuentan)
app.get('/api/personal/resumen', (req, res) => {
    const query = `
        SELECT 
            COUNT(*) as total,
            CAST(SUM(CASE WHEN sabe_manejar = 1 THEN 1 ELSE 0 END) AS UNSIGNED) as saben_manejar,
            CAST(SUM(CASE WHEN rol = 'JefeAdmin' THEN 1 ELSE 0 END) AS UNSIGNED) as jefes,
            CAST(SUM(CASE WHEN rol = 'Admin' THEN 1 ELSE 0 END) AS UNSIGNED) as admins,
            CAST(SUM(CASE WHEN rol = 'Personal' THEN 1 ELSE 0 END) AS UNSIGNED) as personal
        FROM USUARIOS
        WHERE activo = TRUE
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ success: false });
        const r = results[0];
        // El dashboard lee los conteos agrupados por rol en "por_rol" (con la BD vacía, SUM da NULL y se cuenta como 0)
        res.json({ success: true, data: {
            total: r.total,
            saben_manejar: Number(r.saben_manejar || 0),
            por_rol: { JefeAdmin: Number(r.jefes || 0), Admin: Number(r.admins || 0), Personal: Number(r.personal || 0) },
        } });
    });
});

// --- EDICIÓN, CONTRASEÑA, BAJA Y REACTIVACIÓN DE TRABAJADORES ---
// Van DESPUÉS de /api/personal/resumen para que "resumen" no se confunda con un id.
// Solo se pueden modificar cuentas con rol 'Personal'; las de JefeAdmin y Admin responden 403.
// No existe ningún DELETE de usuarios: la baja es lógica (activo = FALSE) y conserva todo su historial.

// Reglas para editar a un trabajador: las mismas del alta, sin contraseña (tiene su propia ruta) y sin rol (no se edita)
const REGLAS_EDICION_TRABAJADOR = {
    nombre:       REGLAS_TRABAJADOR.nombre,
    telefono:     REGLAS_TRABAJADOR.telefono,
    contacto:     REGLAS_TRABAJADOR.contacto,
    sabe_manejar: REGLAS_TRABAJADOR.sabe_manejar,
};

// Dentro de una transacción: lee al usuario y lo "aparta" (FOR UPDATE) para que nadie lo cambie a la vez.
// Lanza 404 si no existe y 403 si no es una cuenta de rol 'Personal'.
async function leerTrabajadorEditable(q, id) {
    const filas = await q("SELECT id_usuario, nombre, rol, activo FROM USUARIOS WHERE id_usuario = ? FOR UPDATE", [id]);
    if (filas.length === 0) throw new ErrorNegocio(404, 'El trabajador no existe.');
    if (filas[0].rol !== 'Personal') throw new ErrorNegocio(403, 'Las cuentas de jefatura y administración no se pueden modificar desde aquí.');
    return filas[0];
}

// Mensaje para quien intenta editar (datos o contraseña) a alguien dado de baja
const MENSAJE_EDITAR_BAJA = 'El trabajador está dado de baja. Reactívalo primero para editarlo.';

// Entrega los datos de un solo usuario (sin contraseña)
app.get('/api/personal/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del trabajador no es válido.' });
    db.query(`${SELECT_PERSONAL} WHERE id_usuario = ?`, [id], (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar al trabajador');
        if (results.length === 0) return res.status(404).json({ success: false, message: 'El trabajador no existe.' });
        res.json({ success: true, data: results[0] });
    });
});

// Cambia nombre, teléfono, contacto de emergencia y si sabe manejar (el rol no se edita)
app.put('/api/personal/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del trabajador no es válido.' });
    const v = validarDatos(req.body, REGLAS_EDICION_TRABAJADOR);
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { nombre, telefono, contacto, sabe_manejar } = v.datos;
    if (!/^\d{10}$/.test(telefono)) return res.status(400).json({ success: false, message: 'El teléfono debe tener 10 dígitos.' });

    transaccion(res, 'actualizar al trabajador', async (q) => {
        const t = await leerTrabajadorEditable(q, id);
        if (!t.activo) throw new ErrorNegocio(409, MENSAJE_EDITAR_BAJA);
        try {
            await q("UPDATE USUARIOS SET nombre = ?, telefono = ?, contacto_emergencia = ?, sabe_manejar = ? WHERE id_usuario = ?",
                [nombre, telefono, contacto, sabe_manejar || 0, id]);
        } catch (err) {
            // USUARIOS.telefono es UNIQUE: otro usuario ya usa ese teléfono para iniciar sesión
            if (err.code === 'ER_DUP_ENTRY') throw new ErrorNegocio(409, 'Ese teléfono ya está registrado.');
            throw err;
        }
    }, () => res.json({ success: true, message: 'Trabajador actualizado.' }));
});

// El jefe le pone una contraseña nueva al trabajador (mínimo 6 caracteres, sin recortar espacios, igual que en el alta)
app.put('/api/personal/:id/password', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del trabajador no es válido.' });
    const v = validarDatos(req.body, { password: REGLAS_TRABAJADOR.password });
    if (v.error) return res.status(400).json({ success: false, message: v.error });

    transaccion(res, 'restablecer la contraseña', async (q) => {
        const t = await leerTrabajadorEditable(q, id);
        if (!t.activo) throw new ErrorNegocio(409, MENSAJE_EDITAR_BAJA);
        await q("UPDATE USUARIOS SET password = ? WHERE id_usuario = ?", [v.datos.password, id]);
    }, () => res.json({ success: true, message: 'Contraseña restablecida.' }));
});

// Da de baja a un trabajador (baja lógica, todo en una transacción):
// - si tiene herramientas sin devolver, no se da de baja (409);
// - se quitan sus asignaciones de obra y de vehículo POSTERIORES a hoy (las de hoy y las pasadas son historial);
// - se marca activo = FALSE con la fecha de hoy.
app.put('/api/personal/:id/baja', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del trabajador no es válido.' });

    transaccion(res, 'dar de baja al trabajador', async (q) => {
        const t = await leerTrabajadorEditable(q, id);
        if (!t.activo) throw new ErrorNegocio(409, `${t.nombre} ya estaba dado de baja.`);

        const pendientes = await q(`SELECT h.nombre FROM PRESTAMO_HERRAMIENTAS p
                                    JOIN HERRAMIENTAS h ON p.id_herramienta = h.id_herramienta
                                    WHERE p.id_usuario = ? AND p.fecha_devolucion IS NULL
                                    ORDER BY h.nombre`, [id]);
        if (pendientes.length > 0) {
            throw new ErrorNegocio(409, `Tiene herramientas sin devolver: ${pendientes.map((h) => h.nombre).join(', ')}.`);
        }

        const obras = await q("DELETE FROM ASIGNACION_OBRAS WHERE id_usuario = ? AND fecha > CURDATE()", [id]);
        const vehiculos = await q("DELETE FROM ASIGNACION_VEHICULOS WHERE id_usuario = ? AND fecha > CURDATE()", [id]);
        await q("UPDATE USUARIOS SET activo = FALSE, fecha_baja = CURDATE() WHERE id_usuario = ?", [id]);
        return { nombre: t.nombre, obras: obras.affectedRows, vehiculos: vehiculos.affectedRows };
    }, (r) => {
        const total = r.obras + r.vehiculos;
        const detalle = total === 0 ? 'No tenía asignaciones futuras.'
            : `Se ${total === 1 ? 'quitó 1 asignación futura' : `quitaron ${total} asignaciones futuras`} (${r.obras} de obra, ${r.vehiculos} de vehículo).`;
        res.json({ success: true, message: `${r.nombre} quedó dado de baja. ${detalle}`,
            data: { asignaciones_obra_quitadas: r.obras, asignaciones_vehiculo_quitadas: r.vehiculos, total_quitadas: total } });
    });
});

// Reactiva a un trabajador dado de baja: vuelve a poder iniciar sesión y a recibir préstamos y asignaciones
app.put('/api/personal/:id/reactivar', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del trabajador no es válido.' });

    transaccion(res, 'reactivar al trabajador', async (q) => {
        const t = await leerTrabajadorEditable(q, id);
        if (t.activo) throw new ErrorNegocio(409, `${t.nombre} ya está activo.`);
        await q("UPDATE USUARIOS SET activo = TRUE, fecha_baja = NULL WHERE id_usuario = ?", [id]);
        return t.nombre;
    }, (nombre) => res.json({ success: true, message: `${nombre} fue reactivado.` }));
});

// Muestra qué herramientas están prestadas actualmente, quién las tiene y en qué obra
app.get('/api/prestamos/abiertos', (req, res) => {
    const query = `
        SELECT p.id_prestamo, h.nombre AS herramienta, u.nombre AS trabajador, o.nombre AS obra, p.fecha_prestamo
        FROM PRESTAMO_HERRAMIENTAS p
        JOIN HERRAMIENTAS h ON p.id_herramienta = h.id_herramienta
        JOIN USUARIOS u ON p.id_usuario = u.id_usuario
        LEFT JOIN OBRAS o ON p.id_obra = o.id_obra
        WHERE p.fecha_devolucion IS NULL
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ success: false });
        res.json({ success: true, data: results });
    });
});

// --- MATERIALES (catálogo: alta, consulta, cambios y baja) ---

// Reglas que debe cumplir un material, según la tabla MATERIALES de creacion.sql
const REGLAS_MATERIAL = {
    nombre:        { etiqueta: 'Nombre', tipo: 'texto', requerido: true, max: 150 },
    descripcion:   { etiqueta: 'Descripción', tipo: 'texto', max: 65535 },
    unidad_medida: { etiqueta: 'Unidad de medida', tipo: 'texto', max: 20 },
};

// Consulta base de materiales: incluye cuántas veces se ha usado y cuánto se ha gastado en total
const SELECT_MATERIALES = `
    SELECT m.id_material, m.nombre, m.descripcion, m.unidad_medida,
           (SELECT COUNT(*) FROM USO_MATERIALES um WHERE um.id_material = m.id_material) AS usos,
           (SELECT COALESCE(SUM(um.cantidad), 0) FROM USO_MATERIALES um WHERE um.id_material = m.id_material) AS cantidad_total
    FROM MATERIALES m
`;

// Cuánto material se gastó en el mes actual, sumado por material (lo usa el dashboard).
// Va ANTES de /api/materiales/:id para que "consumo-mes" no se confunda con un id.
app.get('/api/materiales/consumo-mes', (req, res) => {
    const query = `
        SELECT m.id_material, m.nombre AS material, m.unidad_medida AS unidad,
               SUM(um.cantidad) AS cantidad, COUNT(*) AS registros
        FROM USO_MATERIALES um
        JOIN MATERIALES m ON um.id_material = m.id_material
        WHERE um.fecha >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
          AND um.fecha < DATE_FORMAT(CURDATE(), '%Y-%m-01') + INTERVAL 1 MONTH
        GROUP BY m.id_material, m.nombre, m.unidad_medida
        ORDER BY cantidad DESC
        LIMIT 10
    `;
    db.query(query, (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar el consumo del mes');
        res.json({ success: true, data: results });
    });
});

// Entrega el catálogo completo de materiales, ordenado por nombre
app.get('/api/materiales', (req, res) => {
    db.query(`${SELECT_MATERIALES} ORDER BY m.nombre`, (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar los materiales');
        res.json({ success: true, data: results });
    });
});

// Entrega los datos de un solo material
app.get('/api/materiales/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del material no es válido.' });
    db.query(`${SELECT_MATERIALES} WHERE m.id_material = ?`, [id], (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar el material');
        if (results.length === 0) return res.status(404).json({ success: false, message: 'El material no existe.' });
        res.json({ success: true, data: results[0] });
    });
});

// Registra un material nuevo en el catálogo
app.post('/api/materiales', (req, res) => {
    const v = validarDatos(req.body, REGLAS_MATERIAL);
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { nombre, descripcion, unidad_medida } = v.datos;
    db.query("INSERT INTO MATERIALES (nombre, descripcion, unidad_medida) VALUES (?, ?, ?)", [nombre, descripcion, unidad_medida], (err, result) => {
        if (err) return responderErrorBD(res, err, 'guardar el material');
        res.status(201).json({ success: true, message: 'Material registrado.', data: { id_material: result.insertId } });
    });
});

// Cambia los datos de un material
app.put('/api/materiales/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del material no es válido.' });
    const v = validarDatos(req.body, REGLAS_MATERIAL);
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { nombre, descripcion, unidad_medida } = v.datos;
    db.query("UPDATE MATERIALES SET nombre = ?, descripcion = ?, unidad_medida = ? WHERE id_material = ?", [nombre, descripcion, unidad_medida, id], (err, result) => {
        if (err) return responderErrorBD(res, err, 'actualizar el material');
        if (result.affectedRows === 0) return res.status(404).json({ success: false, message: 'El material no existe.' });
        res.json({ success: true, message: 'Material actualizado.' });
    });
});

// Borra un material (solo si nunca se ha usado en una obra)
app.delete('/api/materiales/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del material no es válido.' });
    db.query("DELETE FROM MATERIALES WHERE id_material = ?", [id], (err, result) => {
        if (err) return responderErrorBD(res, err, 'eliminar el material');
        if (result.affectedRows === 0) return res.status(404).json({ success: false, message: 'El material no existe.' });
        res.json({ success: true, message: 'Material eliminado.' });
    });
});

// --- USO DE MATERIALES EN OBRAS ---

// Entrega los últimos 50 usos de material registrados (si se manda ?id_obra=N, solo los de esa obra)
app.get('/api/uso-materiales', (req, res) => {
    let filtro = '';
    const params = [];
    if (req.query.id_obra !== undefined) {
        const idObra = Number(req.query.id_obra);
        if (!Number.isInteger(idObra) || idObra < 1) return res.status(400).json({ success: false, message: 'El id de la obra no es válido.' });
        filtro = 'WHERE um.id_obra = ?';
        params.push(idObra);
    }
    const query = `
        SELECT um.id_uso_material, um.fecha, um.cantidad,
               um.id_material, m.nombre AS material, m.unidad_medida AS unidad,
               um.id_obra, o.nombre AS obra
        FROM USO_MATERIALES um
        JOIN MATERIALES m ON um.id_material = m.id_material
        LEFT JOIN OBRAS o ON um.id_obra = o.id_obra
        ${filtro}
        ORDER BY um.fecha DESC, um.id_uso_material DESC
        LIMIT 50
    `;
    db.query(query, params, (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar los usos de material');
        res.json({ success: true, data: results });
    });
});

// Registra cuánto material se usó en una obra en una fecha.
// La cantidad debe ser mayor que 0 y la fecha no puede ser futura (se registra lo que ya se usó).
app.post('/api/uso-materiales', (req, res) => {
    const v = validarDatos(req.body, {
        id_obra:     { etiqueta: 'Obra', tipo: 'entero', requerido: true },
        id_material: { etiqueta: 'Material', tipo: 'entero', requerido: true },
        cantidad:    { etiqueta: 'Cantidad', tipo: 'decimal', requerido: true, mayorQueCero: true },
        fecha:       { etiqueta: 'Fecha', tipo: 'fecha', requerido: true },
    });
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const { id_obra, id_material, cantidad, fecha } = v.datos;
    // Las fechas "AAAA-MM-DD" se pueden comparar como texto
    if (fecha > fechaLocalHoy()) return res.status(400).json({ success: false, message: 'La fecha no puede ser futura: registra el material cuando ya se haya usado.' });

    const query = "INSERT INTO USO_MATERIALES (id_obra, id_material, cantidad, fecha) VALUES (?, ?, ?, ?)";
    db.query(query, [id_obra, id_material, cantidad, fecha], (err, result) => {
        if (err) return responderErrorBD(res, err, 'registrar el uso de material');
        res.status(201).json({ success: true, message: 'Uso de material registrado.', data: { id_uso_material: result.insertId } });
    });
});

// Borra un registro de uso de material (por ejemplo, si se capturó mal)
app.delete('/api/uso-materiales/:id', (req, res) => {
    const id = leerId(req);
    if (!id) return res.status(400).json({ success: false, message: 'El id del registro no es válido.' });
    db.query("DELETE FROM USO_MATERIALES WHERE id_uso_material = ?", [id], (err, result) => {
        if (err) return responderErrorBD(res, err, 'eliminar el registro de uso');
        if (result.affectedRows === 0) return res.status(404).json({ success: false, message: 'El registro de uso no existe.' });
        res.json({ success: true, message: 'Registro de uso eliminado.' });
    });
});

// --- ACTIVIDAD RECIENTE (lo último que pasó en el sistema, para el dashboard) ---

// Junta en una sola lista los últimos préstamos, devoluciones, usos de material y entradas de asistencia.
// Cada evento tiene la forma { tipo, descripcion, fecha } y se regresan los 10 más recientes.
// - tipo: 'prestamo' | 'devolucion' | 'uso_material' | 'asistencia'
// - Las tablas solo guardan la fecha (sin hora), salvo asistencia (hora_entrada); por eso, dentro de un
//   mismo día van primero las entradas (por hora) y después los demás eventos, del registro más nuevo al más viejo.
// - Cada tipo aporta a lo más 3 eventos antes de unirse: así la lista es variada (no solo asistencias)
//   y no se leen tablas completas.
app.get('/api/actividad-reciente', (req, res) => {
    // Quita los ceros sobrantes de una cantidad DECIMAL: 250.00 -> 250, 30.50 -> 30.5
    const cantidadLimpia = "TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM um.cantidad))";
    const query = `
        SELECT tipo, descripcion, fecha
        FROM (
            (SELECT 'prestamo' AS tipo,
                    CONCAT(COALESCE(u.nombre, 'Un trabajador'), ' recibió ', h.nombre, ' para ', COALESCE(o.nombre, 'una obra')) AS descripcion,
                    p.fecha_prestamo AS fecha, NULL AS hora, p.id_prestamo AS orden
             FROM PRESTAMO_HERRAMIENTAS p
             JOIN HERRAMIENTAS h ON p.id_herramienta = h.id_herramienta
             LEFT JOIN USUARIOS u ON p.id_usuario = u.id_usuario
             LEFT JOIN OBRAS o ON p.id_obra = o.id_obra
             WHERE p.fecha_prestamo IS NOT NULL
             ORDER BY p.fecha_prestamo DESC, p.id_prestamo DESC LIMIT 3)
            UNION ALL
            (SELECT 'devolucion',
                    CONCAT(COALESCE(u.nombre, 'Un trabajador'), ' devolvió ', h.nombre),
                    p.fecha_devolucion, NULL, p.id_prestamo
             FROM PRESTAMO_HERRAMIENTAS p
             JOIN HERRAMIENTAS h ON p.id_herramienta = h.id_herramienta
             LEFT JOIN USUARIOS u ON p.id_usuario = u.id_usuario
             WHERE p.fecha_devolucion IS NOT NULL
             ORDER BY p.fecha_devolucion DESC, p.id_prestamo DESC LIMIT 3)
            UNION ALL
            (SELECT 'uso_material',
                    CONCAT(${cantidadLimpia}, ' ', COALESCE(m.unidad_medida, ''), ' de ', m.nombre, ' en ', COALESCE(o.nombre, 'una obra')),
                    um.fecha, NULL, um.id_uso_material
             FROM USO_MATERIALES um
             JOIN MATERIALES m ON um.id_material = m.id_material
             LEFT JOIN OBRAS o ON um.id_obra = o.id_obra
             WHERE um.fecha IS NOT NULL
             ORDER BY um.fecha DESC, um.id_uso_material DESC LIMIT 3)
            UNION ALL
            (SELECT 'asistencia',
                    CONCAT(u.nombre, ' registró entrada a las ', TIME_FORMAT(ad.hora_entrada, '%H:%i'),
                           IF(ad.ubicacion IS NULL OR ad.ubicacion = '', '', CONCAT(' en ', ad.ubicacion))),
                    ad.fecha, ad.hora_entrada, ad.id_asistencia
             FROM ASISTENCIA_DIARIA ad
             JOIN USUARIOS u ON ad.id_usuario = u.id_usuario
             WHERE ad.hora_entrada IS NOT NULL
             ORDER BY ad.fecha DESC, ad.hora_entrada DESC LIMIT 3)
        ) AS eventos
        -- Si un préstamo se devuelve el mismo día, la devolución (que pasó después) va primero
        ORDER BY fecha DESC, hora DESC, orden DESC, (tipo = 'devolucion') DESC
        LIMIT 10
    `;
    db.query(query, (err, results) => {
        if (err) return responderErrorBD(res, err, 'consultar la actividad reciente');
        res.json({ success: true, data: results });
    });
});

// --- RESPUESTAS PARA PETICIONES QUE NO SE PUEDEN ATENDER ---

// Si piden una dirección de la API que no existe, responde 404 con el mismo formato que el resto
app.use('/api', (req, res) => {
    res.status(404).json({ success: false, message: 'La ruta solicitada no existe.' });
});

// Si el formulario llega con un formato que no se puede leer (JSON mal escrito), responde 400 en lugar de una página de error
app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ success: false, message: 'Los datos enviados no tienen un formato válido.' });
    }
    console.error('Error inesperado:', err);
    res.status(500).json({ success: false, message: 'Error interno del servidor.' });
});

// ===================================================================
// ENCENDIDO DEL PROGRAMA
// ===================================================================
const PORT = 3000; // Número de puerta digital por donde entrarán los usuarios

// Enciende el sistema y avisa en pantalla que ya está listo para usarse
app.listen(PORT, () => console.log(`Servidor en http://localhost:${PORT}`));
