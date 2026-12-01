/*
 * Puente de comunicación entre las pantallas y el servidor.
 * Ninguna pantalla pide información directamente: todas usan estas funciones.
 * Siempre entregan una respuesta ordenada con: si funcionó, los datos, el error (si hubo) y el código de respuesta.
 */

/* =====================================================================
 * 1. VIGILANCIA DE INTERNET Y MENSAJES DE ERROR CLAROS
 * ===================================================================== */

// Avisa a toda la aplicación si hay buena conexión, si falló el servidor o si se fue el internet
function avisarConexion(estado) {
  window.dispatchEvent(new CustomEvent('sie:conexion', { detail: { estado } }));
}

// Traduce los números de error del servidor a frases fáciles de entender para el usuario
function mensajePorEstado(status) {
  if (status === 401) return 'Credenciales incorrectas.';
  if (status === 404) return 'El recurso solicitado no existe.';
  if (status >= 500) return 'El servidor no pudo consultar la base de datos.';
  return 'Ocurrió un error inesperado.';
}

// Función principal que envía cualquier petición al servidor, espera la respuesta y revisa que no haya fallos
async function solicitar(ruta, { metodo = 'GET', cuerpo } = {}) {
  try {
    // Prepara el paquete de envío indicando que esperamos recibir información ordenada
    const opciones = { method: metodo, headers: { Accept: 'application/json' } };
    
    // Si llevamos datos para guardar (como un formulario), los empaqueta en formato de texto estructurado
    if (cuerpo !== undefined) {
      opciones.headers['Content-Type'] = 'application/json';
      opciones.body = JSON.stringify(cuerpo);
    }
    
    // Envía la petición al servidor y espera su respuesta
    const res = await fetch(ruta, opciones);
    let json = null;
    try { json = await res.json(); } catch { /* Si la respuesta viene vacía, continúa sin trabarse */ }

    // Actualiza el indicador visual de conexión según cómo respondió el servidor
    avisarConexion(res.status >= 500 ? 'error' : 'ok');

    // Si algo salió mal o el servidor rechazó la acción, prepara el mensaje de error correspondiente
    if (!res.ok || !json || json.success === false) {
      const error = res.status >= 500 ? mensajePorEstado(res.status) : (json && json.message) || mensajePorEstado(res.status);
      return { ok: false, data: null, error, status: res.status };
    }
    
    // Si todo salió bien, entrega los datos listos para mostrarse en pantalla
    return { ok: true, data: json, error: null, status: res.status };
  } catch {
    // Si se cortó el internet o el servidor está apagado, avisa que estamos sin conexión
    avisarConexion('offline');
    return { ok: false, data: null, error: 'No se pudo conectar con el servidor.', status: 0 };
  }
}

/* =====================================================================
 * 2. ACCESO DE USUARIOS Y TAREAS PRINCIPALES
 * ===================================================================== */

// Envía teléfono y contraseña para iniciar sesión y devuelve los datos del usuario si son correctos
export async function login(telefono, password) {
  const r = await solicitar('/api/login', { metodo: 'POST', cuerpo: { telefono, password } });
  return r.ok ? { ...r, data: r.data.user } : r;
}

// Envía los datos de un formulario para crear la cuenta de un trabajador nuevo
export async function registrarTrabajador({ nombre, telefono, contacto, sabe_manejar, password }) {
  const r = await solicitar('/api/registrar', {
    metodo: 'POST',
    cuerpo: { nombre, telefono, contacto, sabe_manejar, password },
  });
  return r.ok ? { ...r, data: { message: r.data.message } } : r;
}

// Pide la lista general de asistencias para que el jefe las revise
export async function asistenciaObras() {
  const r = await solicitar('/api/jefe/asistencia-obras');
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Pide las obras o tareas que tiene asignadas un trabajador específico
export async function misAsignaciones(idUsuario) {
  const r = await solicitar(`/api/trabajador/asignaciones?id_usuario=${idUsuario}`);
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

/* =====================================================================
 * 3. CONSULTAS DE INFORMACIÓN, ASISTENCIA Y CATÁLOGOS
 * ===================================================================== */

// Revisa si el trabajador ya marcó su entrada o salida el día de hoy
export async function miAsistenciaHoy(idUsuario) {
  const r = await solicitar(`/api/asistencia/hoy?id_usuario=${idUsuario}`);
  return r.ok ? { ...r, data: r.data.data || {} } : r;
}

// Trae el historial de los últimos días de asistencia de un trabajador
export async function historialAsistencia(idUsuario) {
  const r = await solicitar(`/api/asistencia/historial?id_usuario=${idUsuario}`);
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Guarda la hora de entrada y la ubicación actual del trabajador
export async function registrarEntrada(idUsuario, ubicacion) {
  const r = await solicitar('/api/asistencia/entrada', {
    metodo: 'POST', cuerpo: { id_usuario: idUsuario, ubicacion }
  });
  return r;
}

// Guarda la hora de salida del trabajador al terminar su jornada
export async function registrarSalida(idUsuario) {
  const r = await solicitar('/api/asistencia/salida', {
    metodo: 'POST', cuerpo: { id_usuario: idUsuario }
  });
  return r;
}

// Trae la lista completa de obras registradas
export async function obras() {
  const r = await solicitar('/api/obras');
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Trae la lista completa de clientes
export async function clientes() {
  const r = await solicitar('/api/clientes');
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Envía la información para registrar una obra nueva
export async function crearObra(datos) {
  const r = await solicitar('/api/obras', { metodo: 'POST', cuerpo: datos });
  return r;
}

// Guarda los cambios de una obra (también sirve para cerrarla con estado 'Terminada')
export async function actualizarObra(id, datos) {
  return solicitar(`/api/obras/${encodeURIComponent(id)}`, { metodo: 'PUT', cuerpo: datos });
}

// Borra una obra (el servidor lo impide si ya tiene historial)
export async function eliminarObra(id) {
  return solicitar(`/api/obras/${encodeURIComponent(id)}`, { metodo: 'DELETE' });
}

// Registra un cliente nuevo
export async function crearCliente(datos) {
  return solicitar('/api/clientes', { metodo: 'POST', cuerpo: datos });
}

// Guarda los cambios de un cliente
export async function actualizarCliente(id, datos) {
  return solicitar(`/api/clientes/${encodeURIComponent(id)}`, { metodo: 'PUT', cuerpo: datos });
}

// Borra un cliente (el servidor lo impide si tiene obras)
export async function eliminarCliente(id) {
  return solicitar(`/api/clientes/${encodeURIComponent(id)}`, { metodo: 'DELETE' });
}

// Consulta cuántos empleados hay en total y cuántos saben conducir
export async function resumenPlantilla() {
  const r = await solicitar('/api/personal/resumen');
  return r.ok ? { ...r, data: r.data.data || {} } : r;
}

// Trae el inventario de herramientas y su estado
export async function herramientas() {
  const r = await solicitar('/api/herramientas');
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Registra una herramienta nueva
export async function crearHerramienta(datos) {
  return solicitar('/api/herramientas', { metodo: 'POST', cuerpo: datos });
}

// Guarda los cambios de una herramienta (el estado 'Prestada' solo lo cambian préstamo y devolución)
export async function actualizarHerramienta(id, datos) {
  return solicitar(`/api/herramientas/${encodeURIComponent(id)}`, { metodo: 'PUT', cuerpo: datos });
}

// Borra una herramienta (el servidor lo impide si ya tiene préstamos)
export async function eliminarHerramienta(id) {
  return solicitar(`/api/herramientas/${encodeURIComponent(id)}`, { metodo: 'DELETE' });
}

// Trae los últimos préstamos de herramientas (abiertos primero); si se indica una obra, solo los de esa obra
export async function prestamos(idObra = null) {
  const r = await solicitar(idObra ? `/api/prestamos?id_obra=${encodeURIComponent(idObra)}` : '/api/prestamos');
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Trae la cuadrilla de una obra: quién ha sido asignado, cuántos días y si está asignado hoy
export async function cuadrillaObra(idObra) {
  const r = await solicitar(`/api/obras/${encodeURIComponent(idObra)}/cuadrilla`);
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Presta una herramienta disponible a un trabajador para una obra
export async function prestarHerramienta({ id_herramienta, id_usuario, id_obra }) {
  return solicitar('/api/prestamos', { metodo: 'POST', cuerpo: { id_herramienta, id_usuario, id_obra } });
}

// Registra la devolución de un préstamo (la herramienta vuelve a Disponible)
export async function devolverPrestamo(idPrestamo) {
  return solicitar(`/api/prestamos/${encodeURIComponent(idPrestamo)}/devolver`, { metodo: 'PUT' });
}

// Trae la lista de vehículos y su estado
export async function vehiculos() {
  const r = await solicitar('/api/vehiculos');
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Registra un vehículo nuevo
export async function crearVehiculo(datos) {
  return solicitar('/api/vehiculos', { metodo: 'POST', cuerpo: datos });
}

// Guarda los cambios de un vehículo
export async function actualizarVehiculo(id, datos) {
  return solicitar(`/api/vehiculos/${encodeURIComponent(id)}`, { metodo: 'PUT', cuerpo: datos });
}

// Borra un vehículo (el servidor lo impide si ya tiene asignaciones)
export async function eliminarVehiculo(id) {
  return solicitar(`/api/vehiculos/${encodeURIComponent(id)}`, { metodo: 'DELETE' });
}

// Trae las asignaciones de vehículo de un día (fecha "AAAA-MM-DD")
export async function asignacionesVehiculo(fecha) {
  const r = await solicitar(`/api/asignaciones-vehiculo?fecha=${encodeURIComponent(fecha)}`);
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Asigna un vehículo a un trabajador para una obra en una fecha
export async function asignarVehiculo({ id_vehiculo, id_usuario, id_obra, fecha }) {
  return solicitar('/api/asignaciones-vehiculo', { metodo: 'POST', cuerpo: { id_vehiculo, id_usuario, id_obra, fecha } });
}

// Quita una asignación de vehículo
export async function quitarAsignacionVehiculo(id) {
  return solicitar(`/api/asignaciones-vehiculo/${encodeURIComponent(id)}`, { metodo: 'DELETE' });
}

// Consulta el gasto de materiales del mes
export async function consumoMateriales() {
  const r = await solicitar('/api/materiales/consumo-mes');
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Trae el catálogo de materiales (con cuántas veces se ha usado cada uno)
export async function materiales() {
  const r = await solicitar('/api/materiales');
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Registra un material nuevo en el catálogo
export async function crearMaterial(datos) {
  return solicitar('/api/materiales', { metodo: 'POST', cuerpo: datos });
}

// Guarda los cambios de un material
export async function actualizarMaterial(id, datos) {
  return solicitar(`/api/materiales/${encodeURIComponent(id)}`, { metodo: 'PUT', cuerpo: datos });
}

// Borra un material (el servidor lo impide si ya se usó en alguna obra)
export async function eliminarMaterial(id) {
  return solicitar(`/api/materiales/${encodeURIComponent(id)}`, { metodo: 'DELETE' });
}

// Trae los últimos usos de material registrados; si se indica una obra, solo los de esa obra
export async function usosMaterial(idObra = null) {
  const r = await solicitar(idObra ? `/api/uso-materiales?id_obra=${encodeURIComponent(idObra)}` : '/api/uso-materiales');
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Registra cuánto material se usó en una obra en una fecha
export async function registrarUsoMaterial({ id_obra, id_material, cantidad, fecha }) {
  return solicitar('/api/uso-materiales', { metodo: 'POST', cuerpo: { id_obra, id_material, cantidad, fecha } });
}

// Borra un registro de uso de material capturado por error
export async function eliminarUsoMaterial(id) {
  return solicitar(`/api/uso-materiales/${encodeURIComponent(id)}`, { metodo: 'DELETE' });
}

// Consulta qué herramientas están prestadas y aún no se devuelven
export async function prestamosAbiertos() {
  const r = await solicitar('/api/prestamos/abiertos');
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Trae la lista de los últimos movimientos realizados en el sistema
export async function actividadReciente() {
  const r = await solicitar('/api/actividad-reciente');
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Trae el directorio de trabajadores. estado: 'activos' (por omisión), 'bajas' o 'todos'.
// Los formularios de préstamos y asignaciones usan el valor por omisión: así nunca ofrecen a alguien dado de baja.
export async function personal(estado = 'activos') {
  const r = await solicitar(`/api/personal?estado=${encodeURIComponent(estado)}`);
  return r.ok ? { ...r, data: r.data.data || [] } : r;
}

// Guarda los cambios de un trabajador { nombre, telefono, contacto, sabe_manejar } (el rol no se edita)
export async function actualizarTrabajador(id, datos) {
  return solicitar(`/api/personal/${encodeURIComponent(id)}`, { metodo: 'PUT', cuerpo: datos });
}

// Le pone una contraseña nueva a un trabajador
export async function restablecerPassword(id, password) {
  return solicitar(`/api/personal/${encodeURIComponent(id)}/password`, { metodo: 'PUT', cuerpo: { password } });
}

// Da de baja a un trabajador (baja lógica; el servidor lo impide si tiene herramientas sin devolver)
export async function darDeBajaTrabajador(id) {
  return solicitar(`/api/personal/${encodeURIComponent(id)}/baja`, { metodo: 'PUT' });
}

// Reactiva a un trabajador dado de baja
export async function reactivarTrabajador(id) {
  return solicitar(`/api/personal/${encodeURIComponent(id)}/reactivar`, { metodo: 'PUT' });
}
