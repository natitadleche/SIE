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
// Tipos: 'texto', 'entero' (id mayor a 0), 'decimal', 'fecha' (AAAA-MM-DD) y 'opcion' (de una lista fija).
function validarDatos(entrada, reglas) {
    const datos = {};
    for (const [campo, r] of Object.entries(reglas)) {
        let valor = (entrada || {})[campo];
        if (typeof valor === 'string') valor = valor.trim();

        // Campo vacío: error si es obligatorio; si no, se guarda como NULL
        if (valor === undefined || valor === null || valor === '') {
            if (r.requerido) return { error: `El campo "${r.etiqueta}" es obligatorio.` };
            datos[campo] = null;
            continue;
        }

        if (r.tipo === 'texto') {
            if (typeof valor !== 'string') return { error: `El campo "${r.etiqueta}" debe ser texto.` };
            if (r.max && valor.length > r.max) return { error: `El campo "${r.etiqueta}" admite máximo ${r.max} caracteres.` };
        } else if (r.tipo === 'entero') {
            valor = Number(valor);
            if (!Number.isInteger(valor) || valor < 1) return { error: `El campo "${r.etiqueta}" no es válido.` };
        } else if (r.tipo === 'decimal') {
            valor = Number(valor);
            if (!Number.isFinite(valor)) return { error: `El campo "${r.etiqueta}" debe ser un número.` };
            if (r.mayorQueCero && valor <= 0) return { error: `El campo "${r.etiqueta}" debe ser mayor que 0.` };
            if (valor < 0) return { error: `El campo "${r.etiqueta}" no puede ser negativo.` };
            // DECIMAL(10,2) admite hasta 99,999,999.99
            if (valor > 99999999.99) return { error: `El campo "${r.etiqueta}" es demasiado grande (máximo 99,999,999.99).` };
            valor = Math.round(valor * 100) / 100;
        } else if (r.tipo === 'fecha') {
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(valor));
            const d = m && new Date(+m[1], +m[2] - 1, +m[3]);
            // Revisa que la fecha exista de verdad (por ejemplo, rechaza 2026-02-30)
            if (!d || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) {
                return { error: `El campo "${r.etiqueta}" debe ser una fecha válida (AAAA-MM-DD).` };
            }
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

// ===================================================================
// ACCIONES QUE PUEDE HACER EL SISTEMA
// ===================================================================

// --- ENTRADA Y REGISTRO DE USUARIOS ---

// Revisa si el teléfono y contraseña coinciden para dejar entrar al usuario
app.post('/api/login', (req, res) => {
    const { telefono, password } = req.body;
    const query = "SELECT id_usuario, nombre, rol FROM USUARIOS WHERE telefono = ? AND password = ?";
    
    db.query(query, [telefono, password], (err, results) => {
        if (err) return res.status(500).json({ success: false, message: "Error interno" });
        if (results.length > 0) res.json({ success: true, user: results[0] });
        else res.status(401).json({ success: false, message: "Datos incorrectos" });
    });
});

// Guarda los datos de un trabajador nuevo en la base de datos
app.post('/api/registrar', (req, res) => {
    const { nombre, telefono, contacto, sabe_manejar, password } = req.body;
    const query = "CALL RegistrarTrabajador(?, ?, ?, ?, ?)";
    
    db.query(query, [nombre, telefono, contacto, sabe_manejar, password], (err) => {
        if (err) return res.status(500).json({ success: false, message: "Error al crear cuenta" });
        res.json({ success: true, message: "Trabajador registrado exitosamente." });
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
    nombre:       { etiqueta: 'Nombre de la obra', tipo: 'texto', requerido: true, max: 150 },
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

// Entrega la lista de todos los empleados registrados (sin mostrar sus contraseñas)
app.get('/api/personal', (req, res) => {
    db.query("SELECT id_usuario, nombre, telefono, sabe_manejar, rol FROM USUARIOS", (err, results) => {
        if (err) return res.status(500).json({ success: false });
        res.json({ success: true, data: results });
    });
});

// Entrega la lista de herramientas y dice si están disponibles, ocupadas o dañadas
app.get('/api/herramientas', (req, res) => {
    db.query("SELECT id_herramienta, nombre, numero_serie, estado FROM HERRAMIENTAS", (err, results) => {
        if (err) return res.status(500).json({ success: false });
        res.json({ success: true, data: results });
    });
});

// Entrega la lista de camionetas/autos y su estado actual
app.get('/api/vehiculos', (req, res) => {
    db.query("SELECT id_vehiculo, placas, modelo, estado FROM VEHICULOS", (err, results) => {
        if (err) return res.status(500).json({ success: false });
        res.json({ success: true, data: results });
    });
});

// --- CONTROL DE REPORTES Y ASISTENCIAS ---

// Cuenta cuántos reportes (bitácoras) se hicieron hoy y cuántos ya se subieron a Notion
app.get('/api/bitacoras/resumen-hoy', (req, res) => {
    const query = `
        SELECT COUNT(*) AS registradas, 
               SUM(CASE WHEN sincronizado_notion = 1 THEN 1 ELSE 0 END) AS sincronizadas_notion 
        FROM BITACORAS 
        WHERE DATE(fecha) = CURDATE()
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ success: false });
        res.json({ success: true, data: results[0] });
    });
});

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
app.post('/api/asistencia/entrada', (req, res) => {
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
app.post('/api/asistencia/salida', (req, res) => {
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

// Cuenta cuántos trabajadores hay en total y cuántos de ellos saben manejar
app.get('/api/personal/resumen', (req, res) => {
    const query = `
        SELECT 
            COUNT(*) as total,
            CAST(SUM(CASE WHEN sabe_manejar = 1 THEN 1 ELSE 0 END) AS UNSIGNED) as saben_manejar
        FROM USUARIOS
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ success: false });
        res.json({ success: true, data: results[0] });
    });
});

// Muestra qué herramientas están prestadas actualmente, quién las tiene y en qué obra
app.get('/api/prestamos/abiertos', (req, res) => {
    const query = `
        SELECT h.nombre AS herramienta, u.nombre AS trabajador, o.nombre AS obra, p.fecha_prestamo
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

// --- FUNCIONES EN CONSTRUCCIÓN (Aún no terminadas) ---

// Espacio reservado para mostrar en el futuro cuánto material se gastó en el mes
app.get('/api/materiales/consumo-mes', (req, res) => {
    res.json({ success: true, data: [] });
});

// Espacio reservado para mostrar en el futuro los últimos movimientos del sistema
app.get('/api/actividad-reciente', (req, res) => {
    res.json({ success: true, data: [] });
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
