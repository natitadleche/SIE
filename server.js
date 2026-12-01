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

// Entrega la lista completa de clientes
app.get('/api/clientes', (req, res) => {
    db.query("SELECT id_cliente, nombre, rfc FROM CLIENTES", (err, results) => {
        if (err) return res.status(500).json({ success: false });
        res.json({ success: true, data: results });
    });
});

// Entrega la lista de obras junto con el nombre del cliente dueño de cada obra
app.get('/api/obras', (req, res) => {
    const query = `
        SELECT o.*, c.nombre AS cliente 
        FROM OBRAS o 
        LEFT JOIN CLIENTES c ON o.id_cliente = c.id_cliente
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ success: false });
        res.json({ success: true, data: results });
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
            data: results[0] || { fecha: new Date().toISOString().split('T')[0], hora_entrada: null, hora_salida: null, ubicacion: null } 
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
            SUM(CASE WHEN sabe_manejar = 1 THEN 1 ELSE 0 END) as saben_manejar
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

// Espacio reservado para guardar una obra nueva cuando esté listo su formulario
app.post('/api/obras', (req, res) => {
    res.json({ success: true, message: "Funcionalidad de crear obra habilitada en API" });
});

// ===================================================================
// ENCENDIDO DEL PROGRAMA
// ===================================================================
const PORT = 3000; // Número de puerta digital por donde entrarán los usuarios

// Enciende el sistema y avisa en pantalla que ya está listo para usarse
app.listen(PORT, () => console.log(`Servidor en http://localhost:${PORT}`));
