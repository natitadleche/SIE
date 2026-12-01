/*
 * Pantalla de "Personal" (personal.html) — exclusiva para jefes y administradores.
 * - Registro de nuevos trabajadores: guarda los datos directamente en la base de datos real.
 *   (La base de datos les asigna automáticamente el puesto de "Personal" de campo).
 * - Lista de trabajadores existentes: viene de GET /api/personal (sin contraseñas).
 */
import { montarLayout } from '../layout.js';
import * as api from '../api.js';
import { html, pintar, avatar, badge, aFecha, estadoCarga, estadoVacio, estadoError, alReintentar, mostrarAviso, confirmar } from '../utils.js';
import { ETIQUETAS_ROL } from '../session.js';

// Carga el menú lateral y la barra superior, y verifica que el usuario tenga permiso de jefe
const sesion = montarLayout('personal', 'Personal');
const $ = (id) => document.getElementById(id); // Atajo para encontrar elementos en la pantalla por su nombre
const registradosSesion = []; // Guarda temporalmente en memoria a los trabajadores que vayas registrando hoy

/* =====================================================================
 * 1. REVISIÓN DEL FORMULARIO (Validar antes de guardar)
 * ===================================================================== */

// Pinta el borde rojo en la caja de texto y muestra un aviso abajo si falta un dato o está mal escrito
function marcar(id, mensaje) {
  const input = $(id);
  const p = document.querySelector(`.error-campo[data-para="${id}"]`);
  if (p) { p.textContent = mensaje || ''; p.classList.toggle('hidden', !mensaje); }
  input.setAttribute('aria-invalid', mensaje ? 'true' : 'false');
  input.classList.toggle('border-peligro', Boolean(mensaje));
}

// Revisa que el nombre tenga al menos 3 letras, el teléfono tenga 10 números y las dos contraseñas coincidan
function validar() {
  const nombre = $('alta-nombre').value.trim();
  const telefono = $('alta-telefono').value.trim();
  const pass = $('alta-password').value;
  const pass2 = $('alta-password2').value;
  
  const errores = {
    'alta-nombre': !nombre ? 'Escribe el nombre completo.' : nombre.length < 3 ? 'El nombre es demasiado corto.' : '',
    'alta-telefono': !telefono ? 'Escribe el teléfono.' : !/^\d{10}$/.test(telefono) ? 'El teléfono debe tener 10 dígitos.' : '',
    'alta-password': !pass ? 'Escribe una contraseña.' : pass.length < 6 ? 'Usa al menos 6 caracteres.' : '',
    'alta-password2': pass2 !== pass ? 'Las contraseñas no coinciden.' : '',
  };
  
  Object.entries(errores).forEach(([id, m]) => marcar(id, m));
  // Si hubo algún error, lleva el cursor directo a la primera caja que está mal
  const primero = Object.keys(errores).find((id) => errores[id]);
  if (primero) $(primero).focus();
  return !primero;
}

// Muestra en el recuadro "idCaja" un mensaje verde (tono 'ok') o rojo (error). Sin mensaje, lo oculta.
function mensajeEn(idCaja, tono, mensaje) {
  const clases = tono === 'ok' ? 'bg-ok-tinte text-ok-texto border-ok-borde' : 'bg-peligro-tinte text-peligro-texto border-peligro-borde';
  pintar($(idCaja), mensaje ? html`<div class="flex items-start gap-space-sm p-space-md rounded border ${clases} text-body-md">
    <span class="material-symbols-outlined text-[20px]">${tono === 'ok' ? 'check_circle' : 'error'}</span><p class="flex-1">${mensaje}</p></div>` : '');
  $(idCaja).classList.toggle('hidden', !mensaje);
}

// Muestra un recuadro verde (si se guardó bien) o rojo (si hubo error) justo arriba de los botones del alta
function resultado(tono, mensaje) {
  mensajeEn('alta-resultado', tono, mensaje);
}

// Bloquea el botón y cambia su texto a "Registrando…" mientras espera respuesta para evitar clics repetidos
function ocupado(si) {
  $('alta-enviar').disabled = si;
  $('alta-enviar-texto').textContent = si ? 'Registrando…' : 'Registrar trabajador';
  $('alta-enviar-icono').textContent = si ? 'progress_activity' : 'how_to_reg';
  $('alta-enviar-icono').classList.toggle('animate-spin', si);
}

/* =====================================================================
 * 2. ENVÍO DE DATOS AL SERVIDOR PARA CREAR EL TRABAJADOR
 * ===================================================================== */

async function enviar(e) {
  e.preventDefault(); // Evita que la página se recargue sola al enviar el formulario
  resultado('', '');
  if (!validar()) return; // Si algún campo está mal, se detiene aquí

  // Junta toda la información escrita en las cajas del formulario
  const datos = {
    nombre: $('alta-nombre').value.trim(),
    telefono: $('alta-telefono').value.trim(),
    contacto: $('alta-contacto').value.trim() || null,
    sabe_manejar: $('alta-manejar').checked,
    password: $('alta-password').value,
  };
  
  ocupado(true);
  // Envía los datos al servidor para que los guarde en la base de datos
  const r = await api.registrarTrabajador(datos);
  ocupado(false);

  // Si la base de datos rechazó el registro (por ejemplo, si el teléfono ya estaba registrado), muestra el error
  if (!r.ok) {
    resultado('error', r.status >= 500 ? 'No se pudo registrar: la base de datos rechazó la operación.' : r.error);
    return;
  }
  
  // Si se guardó bien: limpia el formulario, muestra aviso verde y agrega al trabajador en la tarjeta de "Registrados en esta sesión".
  // Primero se limpia, porque al limpiar el formulario también se borra el recuadro de resultado (evento 'reset').
  $('form-alta').reset();
  resultado('ok', `${datos.nombre} quedó registrado con rol Personal. Ya puede iniciar sesión con su teléfono.`);
  mostrarAviso('Trabajador registrado correctamente.', 'ok');
  registradosSesion.unshift({ nombre: datos.nombre, telefono: datos.telefono, sabe_manejar: datos.sabe_manejar });
  pintarRegistradosSesion();
  $('alta-nombre').focus();
  cargarLista(); // La lista de abajo también muestra al trabajador nuevo
}

// Dibuja la tarjeta verde de la derecha con las personas que acabas de dar de alta en este momento
function pintarRegistradosSesion() {
  const el = $('registrados-sesion');
  el.classList.toggle('hidden', registradosSesion.length === 0);
  pintar(el, html`<h2 class="text-title-md text-ok-texto flex items-center gap-space-xs"><span class="material-symbols-outlined">task_alt</span>Registrados en esta sesión</h2>
    <ul class="mt-space-sm flex flex-col gap-space-xs">${registradosSesion.map((p) => html`<li class="flex items-center gap-space-sm text-body-md text-on-surface">
      ${avatar(p.nombre, 'w-8 h-8 text-[11px]')}<span class="flex-1 min-w-0 truncate">${p.nombre}</span><span class="tabular text-body-sm text-on-surface-variant">${p.telefono}</span></li>`)}</ul>`);
}

/* =====================================================================
 * 3. LISTA DE PERSONAL (búsqueda, filtro Activos / Bajas / Todos)
 * ===================================================================== */

// todos: lista completa que manda el servidor (activos y dados de baja); filtro y búsqueda se aplican aquí
const lista = { todos: [], filtro: 'activos', buscar: '' };
const FILTROS = [['activos', 'Activos'], ['bajas', 'Bajas'], ['todos', 'Todos']];

const esActivo = (p) => Number(p.activo) === 1;
// Solo las cuentas de rol 'Personal' tienen botones; las de jefatura y administración solo se muestran
const esEditable = (p) => p.rol === 'Personal';
const buscarPorId = (id) => lista.todos.find((p) => String(p.id_usuario) === String(id));

// Fecha corta sin día de la semana (ejemplo: "26 nov 2026")
function fechaCorta(valor) {
  const d = aFecha(valor);
  return d ? d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
}

// Etiqueta de estado: verde si está activo; gris con la fecha si está dado de baja
function chipEstado(p) {
  return esActivo(p) ? badge('Activo', 'ok', { punto: true }) : badge(`Baja · ${fechaCorta(p.fecha_baja)}`, 'archivo');
}

// Etiqueta del rol, solo para las cuentas que no son de campo (Jefe Administrador, Administrador)
const chipRol = (p) => (esEditable(p) ? '' : badge(ETIQUETAS_ROL[p.rol] || p.rol, 'info'));

// Botones de cada trabajador según su estado. conTexto: en celular se muestra también la palabra.
function botones(p, conTexto) {
  if (!esEditable(p)) return conTexto ? '' : html`<span class="text-body-sm text-apagado" title="Las cuentas de jefatura y administración no se modifican aquí">—</span>`;
  const boton = (accion, icono, texto, peligro = false) => html`<button type="button" data-accion="${accion}" data-id="${p.id_usuario}"
      class="${conTexto ? 'flex-1 min-w-[6.5rem] h-12 px-space-sm gap-1' : 'w-10 h-10'} inline-flex items-center justify-center rounded border border-linea text-label-md whitespace-nowrap ${peligro ? 'text-peligro-texto hover:bg-peligro-tinte' : 'text-primary-container hover:bg-surface-container'}"
      aria-label="${texto}: ${p.nombre}" title="${texto}"><span class="material-symbols-outlined text-[20px]" aria-hidden="true">${icono}</span>${conTexto ? texto : ''}</button>`;
  if (!esActivo(p)) return boton('reactivar', 'how_to_reg', 'Reactivar');
  return html`${boton('editar', 'edit', 'Editar')}${boton('password', 'lock_reset', 'Contraseña')}${boton('baja', 'person_off', 'Dar de baja', true)}`;
}

// Pide la lista completa (activos y bajas) al servidor
async function cargarLista() {
  pintar($('lista-personal'), html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoCarga('Cargando personal…')}</div>`);
  const r = await api.personal('todos');
  if (!r.ok) {
    $('lista-info').textContent = '';
    pintar($('lista-personal'), html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoError(r.error)}</div>`);
    return;
  }
  lista.todos = r.data;
  pintarLista();
}

// Dibuja los botones de filtro con cuántas personas hay en cada uno
function pintarFiltros() {
  const n = { activos: lista.todos.filter(esActivo).length, bajas: lista.todos.filter((p) => !esActivo(p)).length, todos: lista.todos.length };
  pintar($('f-estado'), html`${FILTROS.map(([id, texto]) => html`<button type="button" data-filtro="${id}" aria-pressed="${id === lista.filtro}"
    class="h-12 md:h-10 px-space-md rounded-full text-label-md border whitespace-nowrap ${id === lista.filtro ? 'bg-primary-container text-white border-primary-container' : 'bg-white text-on-surface-variant border-outline-variant hover:border-outline'}">${texto} (${n[id]})</button>`)}`);
  pintar($('lista-chip'), html`<span class="px-2 py-0.5 rounded-full bg-primary-container text-white text-label-md align-middle" title="Usuarios activos">${n.activos}</span>`);
}

// Aplica el filtro de estado y la búsqueda, y dibuja tabla (escritorio) y tarjetas (celular)
function pintarLista() {
  pintarFiltros();
  const q = lista.buscar;
  const visibles = lista.todos.filter((p) =>
    (lista.filtro === 'todos' || (lista.filtro === 'activos') === esActivo(p)) &&
    (!q || `${p.nombre} ${p.telefono || ''}`.toLowerCase().includes(q)));
  const enFiltro = lista.todos.filter((p) => lista.filtro === 'todos' || (lista.filtro === 'activos') === esActivo(p)).length;
  $('lista-info').textContent = lista.todos.length ? `Mostrando ${visibles.length} de ${enFiltro}` : '';

  if (visibles.length === 0) {
    const vacio = q ? estadoVacio('Sin resultados', 'Nadie coincide con la búsqueda.')
      : lista.filtro === 'bajas' ? estadoVacio('Sin bajas', 'No hay trabajadores dados de baja.')
      : estadoVacio('Sin registros', 'Aún no hay personal registrado.');
    pintar($('lista-personal'), html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${vacio}</div>`);
    return;
  }

  // Los dados de baja se ven atenuados y con fondo gris para distinguirlos de un vistazo
  const celda = (p) => (esActivo(p) ? '' : 'bg-archivo-tinte text-on-surface-variant');
  pintar($('lista-personal'), html`
    <!-- Escritorio: tabla -->
    <div class="hidden md:block bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 overflow-x-auto">
      <table class="tabla-sie w-full text-left">
        <thead class="bg-slate-50 border-b-2 border-linea"><tr class="text-label-sm uppercase text-archivo-texto">
          <th scope="col" class="px-space-lg py-space-sm">Trabajador</th>
          <th scope="col" class="px-space-md py-space-sm">Teléfono</th>
          <th scope="col" class="px-space-md py-space-sm">Contacto de emergencia</th>
          <th scope="col" class="px-space-md py-space-sm">Maneja</th>
          <th scope="col" class="px-space-md py-space-sm">Estado</th>
          <th scope="col" class="px-space-md py-space-sm text-right">Acciones</th>
        </tr></thead>
        <tbody>${visibles.map((p) => html`<tr class="border-b border-linea last:border-0">
          <td class="px-space-lg py-space-sm ${celda(p)}"><div class="flex items-center gap-space-sm">
            <span class="${esActivo(p) ? '' : 'opacity-50'}">${avatar(p.nombre)}</span>
            <span class="text-title-md ${esActivo(p) ? 'text-on-surface' : 'text-on-surface-variant'}">${p.nombre}</span>${chipRol(p)}</div></td>
          <td class="px-space-md py-space-sm text-body-md tabular whitespace-nowrap ${celda(p)}">${p.telefono || '—'}</td>
          <td class="px-space-md py-space-sm text-body-md ${celda(p)}">${p.contacto_emergencia || '—'}</td>
          <td class="px-space-md py-space-sm text-body-md ${celda(p)}">${Number(p.sabe_manejar) ? 'Sí' : 'No'}</td>
          <td class="px-space-md py-space-sm ${celda(p)}">${chipEstado(p)}</td>
          <td class="px-space-md py-space-sm ${celda(p)}"><div class="flex justify-end gap-space-xs">${botones(p, false)}</div></td>
        </tr>`)}</tbody>
      </table>
    </div>
    <!-- Celular: tarjetas -->
    <ul class="md:hidden flex flex-col gap-space-sm">${visibles.map((p) => html`<li class="border border-linea rounded-lg shadow-elev-1 p-space-md flex flex-col gap-space-sm ${esActivo(p) ? 'bg-surface-container-lowest' : 'bg-archivo-tinte text-on-surface-variant'}">
      <div class="flex items-start gap-space-sm">
        <span class="${esActivo(p) ? '' : 'opacity-50'}">${avatar(p.nombre)}</span>
        <div class="flex-1 min-w-0">
          <p class="text-title-md break-words ${esActivo(p) ? 'text-on-surface' : 'text-on-surface-variant'}">${p.nombre}</p>
          <div class="mt-1 flex flex-wrap gap-space-xs">${chipEstado(p)}${chipRol(p)}</div>
        </div>
      </div>
      <dl class="grid grid-cols-2 gap-x-space-md gap-y-1 text-body-sm">
        <div><dt class="text-label-sm uppercase text-on-surface-variant">Teléfono</dt><dd class="tabular">${p.telefono || '—'}</dd></div>
        <div><dt class="text-label-sm uppercase text-on-surface-variant">Maneja</dt><dd>${Number(p.sabe_manejar) ? 'Sí' : 'No'}</dd></div>
        <div class="col-span-2"><dt class="text-label-sm uppercase text-on-surface-variant">Contacto de emergencia</dt><dd class="break-words">${p.contacto_emergencia || '—'}</dd></div>
      </dl>
      ${esEditable(p) ? html`<div class="flex flex-wrap gap-space-xs">${botones(p, true)}</div>` : ''}
    </li>`)}</ul>`);
}

// Recuadro sobre la lista con el resultado de la última baja o reactivación (se queda hasta la siguiente acción)
function resultadoLista(tono, mensaje) {
  mensajeEn('lista-resultado', tono, mensaje);
}

/* =====================================================================
 * 4. EDITAR DATOS Y RESTABLECER CONTRASEÑA (modales)
 * ===================================================================== */

let focoPrevio = null; // Botón desde el que se abrió el modal, para regresarle el foco al cerrar
let seleccionado = null; // Trabajador que se está editando

function abrirModal(idModal, idFoco) {
  focoPrevio = document.activeElement;
  $(idModal).classList.replace('hidden', 'flex');
  $(idFoco).focus();
}

function cerrarModales() {
  ['modal-editar', 'modal-password'].forEach((id) => $(id).classList.replace('flex', 'hidden'));
  focoPrevio?.focus();
}

const modalAbierto = () => ['modal-editar', 'modal-password'].some((id) => !$(id).classList.contains('hidden'));

// Abre el formulario de edición con los datos actuales del trabajador
function abrirEdicion(p) {
  seleccionado = p;
  $('form-editar').reset();
  ['ed-nombre', 'ed-telefono'].forEach((id) => marcar(id, ''));
  mensajeEn('ed-resultado', '', '');
  $('ed-titulo').textContent = p.nombre;
  $('ed-nombre').value = p.nombre || '';
  $('ed-telefono').value = p.telefono || '';
  $('ed-contacto').value = p.contacto_emergencia || '';
  $('ed-manejar').checked = Number(p.sabe_manejar) === 1;
  abrirModal('modal-editar', 'ed-nombre');
}

// Revisa el formulario de edición (mismas reglas que el alta) y lo envía
async function guardarEdicion(e) {
  e.preventDefault();
  mensajeEn('ed-resultado', '', '');
  const datos = {
    nombre: $('ed-nombre').value.trim(),
    telefono: $('ed-telefono').value.trim(),
    contacto: $('ed-contacto').value.trim() || null,
    sabe_manejar: $('ed-manejar').checked,
  };
  const errores = {
    'ed-nombre': !datos.nombre ? 'Escribe el nombre completo.' : datos.nombre.length < 3 ? 'El nombre es demasiado corto.' : '',
    'ed-telefono': !datos.telefono ? 'Escribe el teléfono.' : !/^\d{10}$/.test(datos.telefono) ? 'El teléfono debe tener 10 dígitos.' : '',
  };
  Object.entries(errores).forEach(([id, m]) => marcar(id, m));
  const primero = Object.keys(errores).find((id) => errores[id]);
  if (primero) { $(primero).focus(); return; }

  $('ed-guardar').disabled = true;
  const r = await api.actualizarTrabajador(seleccionado.id_usuario, datos);
  $('ed-guardar').disabled = false;
  if (!r.ok) {
    // El servidor explica el motivo (por ejemplo, 409 si el teléfono ya lo usa otra persona)
    mensajeEn('ed-resultado', 'error', r.error);
    if (r.status === 409 && /teléfono/i.test(r.error)) marcar('ed-telefono', r.error);
    return;
  }
  mostrarAviso(`Se guardaron los cambios de ${datos.nombre}.`, 'ok');
  cerrarModales();
  await cargarLista();
}

// Abre el formulario para ponerle una contraseña nueva al trabajador
function abrirPassword(p) {
  seleccionado = p;
  $('form-password').reset();
  ['pw-nueva', 'pw-confirmar'].forEach((id) => marcar(id, ''));
  mensajeEn('pw-resultado', '', '');
  $('pw-titulo').textContent = p.nombre;
  abrirModal('modal-password', 'pw-nueva');
}

// Revisa la contraseña nueva (mínimo 6 caracteres y que coincidan; no se recortan espacios) y la envía
async function guardarPassword(e) {
  e.preventDefault();
  mensajeEn('pw-resultado', '', '');
  const pass = $('pw-nueva').value;
  const pass2 = $('pw-confirmar').value;
  const errores = {
    'pw-nueva': !pass ? 'Escribe la contraseña nueva.' : pass.length < 6 ? 'Usa al menos 6 caracteres.' : '',
    'pw-confirmar': pass2 !== pass ? 'Las contraseñas no coinciden.' : '',
  };
  Object.entries(errores).forEach(([id, m]) => marcar(id, m));
  const primero = Object.keys(errores).find((id) => errores[id]);
  if (primero) { $(primero).focus(); return; }

  $('pw-guardar').disabled = true;
  const r = await api.restablecerPassword(seleccionado.id_usuario, pass);
  $('pw-guardar').disabled = false;
  if (!r.ok) { mensajeEn('pw-resultado', 'error', r.error); return; }
  mostrarAviso(`Contraseña de ${seleccionado.nombre} restablecida.`, 'ok');
  cerrarModales();
}

/* =====================================================================
 * 5. DAR DE BAJA Y REACTIVAR
 * ===================================================================== */

async function darDeBaja(p) {
  const ok = await confirmar({
    titulo: `¿Dar de baja a ${p.nombre}?`,
    mensaje: 'Se quitarán sus asignaciones futuras. Su historial se conserva.',
    textoBoton: 'Dar de baja', tono: 'peligro', icono: 'person_off',
  });
  if (!ok) return;
  const r = await api.darDeBajaTrabajador(p.id_usuario);
  // Si tiene herramientas sin devolver, el servidor responde 409 con sus nombres
  if (!r.ok) { resultadoLista('error', `No se dio de baja a ${p.nombre}. ${r.error}`); return; }
  // El mensaje del servidor dice cuántas asignaciones futuras se quitaron
  resultadoLista('ok', r.data.message);
  mostrarAviso('Trabajador dado de baja.', 'ok');
  await cargarLista();
}

async function reactivar(p) {
  const ok = await confirmar({
    titulo: `¿Reactivar a ${p.nombre}?`,
    mensaje: 'Podrá volver a iniciar sesión y recibir préstamos y asignaciones.',
    textoBoton: 'Reactivar', tono: 'info', icono: 'how_to_reg',
  });
  if (!ok) return;
  const r = await api.reactivarTrabajador(p.id_usuario);
  if (!r.ok) { resultadoLista('error', r.error); return; }
  resultadoLista('ok', r.data.message);
  mostrarAviso('Trabajador reactivado.', 'ok');
  await cargarLista();
}

/* =====================================================================
 * 6. ENCENDIDO DE LA PANTALLA
 * ===================================================================== */

function iniciar() {
  if (!sesion) return;
  $('form-alta').addEventListener('submit', enviar);
  
  // Cuando se presiona "Limpiar", borra también los mensajes y bordes rojos de error
  $('form-alta').addEventListener('reset', () => {
    resultado('', '');
    document.querySelectorAll('#form-alta .campo').forEach((c) => marcar(c.id, ''));
  });
  
  // Impide que escriban letras o más de 10 dígitos en la caja del teléfono
  $('alta-telefono').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 10); });
  
  // Lista: búsqueda, filtro por estado y botones de cada trabajador
  $('f-buscar').addEventListener('input', (e) => { lista.buscar = e.target.value.trim().toLowerCase(); pintarLista(); });
  $('f-estado').addEventListener('click', (e) => {
    const b = e.target.closest('[data-filtro]');
    if (b) { lista.filtro = b.dataset.filtro; pintarLista(); }
  });
  $('lista-personal').addEventListener('click', (e) => {
    const b = e.target.closest('[data-accion]');
    const p = b && buscarPorId(b.dataset.id);
    if (!p) return;
    resultadoLista('', '');
    if (b.dataset.accion === 'editar') abrirEdicion(p);
    else if (b.dataset.accion === 'password') abrirPassword(p);
    else if (b.dataset.accion === 'baja') darDeBaja(p);
    else if (b.dataset.accion === 'reactivar') reactivar(p);
  });

  // Modales: guardar, cerrar con la X, con "Cancelar", tocando el fondo o con Escape
  $('form-editar').addEventListener('submit', guardarEdicion);
  $('form-password').addEventListener('submit', guardarPassword);
  $('ed-telefono').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 10); });
  document.querySelectorAll('[data-cerrar-modal]').forEach((b) => b.addEventListener('click', cerrarModales));
  ['modal-editar', 'modal-password'].forEach((id) => $(id).addEventListener('click', (e) => { if (e.target === $(id)) cerrarModales(); }));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modalAbierto()) cerrarModales(); });

  alReintentar($('lista-personal'), cargarLista);
  cargarLista();
}

iniciar();
