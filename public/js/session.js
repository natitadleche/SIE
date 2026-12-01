/*
 * Control de sesión del usuario dentro de la pestaña del navegador.
 * Se encarga de recordar quién inició sesión y qué pantallas tiene permiso de ver.
 */

// Nombre con el que se guarda la información del usuario en la memoria temporal del navegador
const CLAVE = 'scosie.sesion';

/* =====================================================================
 * 1. PERMISOS POR PUESTO Y NOMBRES AMIGABLES
 * ===================================================================== */

// Lista que define a qué pantallas puede entrar cada tipo de puesto
export const PERMISOS = {
  JefeAdmin: ['panel', 'asistencia', 'dashboard', 'obras', 'clientes', 'personal', 'herramientas', 'vehiculos', 'materiales'],
  Admin:     ['panel', 'asistencia', 'dashboard', 'obras', 'clientes', 'personal', 'herramientas', 'vehiculos', 'materiales'],
  Personal:  ['panel', 'asistencia'],
};

// Convierte los nombres cortos del sistema en títulos completos para mostrarlos en pantalla
export const ETIQUETAS_ROL = {
  JefeAdmin: 'Jefe Administrador',
  Admin: 'Administrador',
  Personal: 'Personal de campo',
};

// Función rápida que responde "sí" o "no" para saber si el usuario pertenece a administración
export const esAdministrativo = (rol) => rol === 'JefeAdmin' || rol === 'Admin';

/* =====================================================================
 * 2. GUARDAR Y LEER LOS DATOS DEL USUARIO ACTIVO
 * ===================================================================== */

// Guarda el número de usuario, su nombre y su puesto después de que inició sesión correctamente
export function guardarSesion(usuario) {
  const datos = {
    id_usuario: usuario.id_usuario,
    nombre: usuario.nombre,
    rol: usuario.rol,
  };
  // Convierte los datos a texto para guardarlos en la memoria de la pestaña actual
  sessionStorage.setItem(CLAVE, JSON.stringify(datos));
  return datos;
}

// Revisa la memoria del navegador para saber quién está conectado y verifica que los datos no estén dañados
export function obtenerSesion() {
  try {
    const datos = JSON.parse(sessionStorage.getItem(CLAVE));
    // Revisa que estén completos los 3 datos básicos y que el puesto sea válido
    if (datos && datos.id_usuario != null && datos.nombre && PERMISOS[datos.rol]) return datos;
  } catch { /* Si alguien alteró o dañó los datos guardados, se ignoran por seguridad */ }
  return null;
}

/* =====================================================================
 * 3. PROTECCIÓN DE PANTALLAS Y CIERRE DE SESIÓN
 * ===================================================================== */

// Revisa en la lista de permisos si el puesto del usuario tiene autorizado abrir esa pantalla
export function tienePermiso(rol, pagina) {
  return (PERMISOS[rol] || []).includes(pagina);
}

// Vigilante que se ejecuta al abrir cualquier pantalla para evitar intrusos antes de mostrar información
export function protegerPagina(pagina) {
  const sesion = obtenerSesion();
  
  // 1. Si nadie ha iniciado sesión, lo regresa de inmediato a la pantalla de entrada (sin dejarlo volver con la flecha "Atrás")
  if (!sesion) {
    location.replace('index.html');
    return null;
  }
  
  // 2. Si inició sesión pero intenta abrir una pantalla de jefe sin tener permiso, lo saca y avisa el motivo
  if (!tienePermiso(sesion.rol, pagina)) {
    location.replace('index.html?motivo=permiso');
    return null;
  }
  
  // Si todo está en orden, deja pasar al usuario y entrega sus datos
  return sesion;
}

// Borra los datos del usuario de la memoria del navegador y lo lleva a la pantalla de inicio avisando que cerró sesión
export function cerrarSesion() {
  sessionStorage.removeItem(CLAVE);
  location.replace('index.html?motivo=salida');
}
