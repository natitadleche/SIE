// Carga la herramienta necesaria para poder hablar con la base de datos
const mysql = require('mysql2');

// Crea un grupo de conexiones listas para usarse al mismo tiempo, 
// evitando que el sistema se vuelva lento cuando varios usuarios entren a la vez
const pool = mysql.createPool({
    // Lugar donde está guardada la base de datos (en esta misma computadora)
    host: 'localhost',
    
    // Nombre de la cuenta con permiso para entrar y hacer cambios
    user: 'admin_app',
    
    // Contraseña de esa cuenta
    password: 'PasswordAdmin123',
    
    // Nombre exacto de la base de datos del proyecto
    database: 'ControlObrasSIE',

    // Entrega las fechas tal como están guardadas ("2026-11-30") en lugar de convertirlas a hora UTC,
    // así el día nunca se recorre por la diferencia de horario
    dateStrings: true,
    
    // Si todas las líneas están ocupadas, hace que los nuevos usuarios esperen su turno en lugar de marcar error
    waitForConnections: true,
    
    // Cantidad máxima de personas o tareas que pueden usar la base de datos exactamente al mismo segundo
    connectionLimit: 10,
    
    // Permite que haya una fila de espera sin límite de personas cuando el sistema esté muy ocupado
    queueLimit: 0
});

// Avisa en la pantalla del servidor que la conexión ya está lista para funcionar
console.log("Pool de conexión a base de datos inicializado.");

// Comparte esta conexión para que las demás partes del programa puedan guardar y leer datos
module.exports = pool;
