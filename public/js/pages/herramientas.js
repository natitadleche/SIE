/*
 * Herramientas y Equipos (herramientas.html) — solo JefeAdmin / Admin.
 *  - Inventario con búsqueda y filtro por estado (GET /api/herramientas).
 *  - Alta, edición y baja de herramientas (POST / PUT / DELETE /api/herramientas).
 *  - Préstamo (POST /api/prestamos) y devolución (PUT /api/prestamos/:id/devolver).
 *    El servidor hace ambos en una transacción y cambia el estado de la herramienta.
 * Estados: Disponible, Prestada y Dañada. 'Prestada' no se elige a mano.
 */
import { montarLayout } from '../layout.js';
import * as api from '../api.js';
import {
  html, pintar, badge, estadoCarga, estadoVacio, estadoError, alReintentar, mostrarAviso, confirmar, formatoFechaCorta,
} from '../utils.js';

const sesion = montarLayout('herramientas', 'Herramientas y Equipos');
const $ = (id) => document.getElementById(id);

// editando: id de la herramienta que se está modificando (null = nueva)
const estado = { herramientas: [], prestamos: [], personal: [], obras: [], buscar: '', fEstado: '', editando: null };

// Color de la etiqueta de cada estado (los mismos que usa el dashboard)
const TONO_ESTADO = { Disponible: 'ok', Prestada: 'info', Dañada: 'peligro' };
const badgeEstado = (e) => badge(e || 'Sin estado', TONO_ESTADO[e] || 'neutro', { punto: e === 'Prestada' });

/* =====================================================================
 * 1. CARGA DE DATOS
 * ===================================================================== */
const cajaCarga = (texto) => html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoCarga(texto)}</div>`;
const cajaError = (error) => html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoError(error)}</div>`;

// Trae inventario y préstamos (lo que cambia con cada acción)
async function cargar() {
  pintar($('kpis'), '');
  pintar($('inventario'), cajaCarga('Cargando inventario…'));
  pintar($('prestamos'), cajaCarga('Cargando préstamos…'));
  const [rh, rp] = await Promise.all([api.herramientas(), api.prestamos()]);

  if (!rh.ok) { $('inventario-info').textContent = ''; pintar($('inventario'), cajaError(rh.error)); }
  else { estado.herramientas = rh.data; pintarKpis(); pintarInventario(); }

  if (!rp.ok) pintar($('prestamos'), cajaError(rp.error));
  else { estado.prestamos = rp.data; pintarPrestamos(); }
}

// Trae trabajadores y obras para el formulario de préstamo (solo se necesitan al prestar)
async function cargarCatalogos() {
  const [ru, ro] = await Promise.all([api.personal(), api.obras()]);
  if (!ru.ok || !ro.ok) return (ru.ok ? ro : ru).error;
  estado.personal = ru.data;
  estado.obras = ro.data;
  return null;
}

/* =====================================================================
 * 2. RESUMEN E INVENTARIO
 * ===================================================================== */
function pintarKpis() {
  const cuenta = (e) => estado.herramientas.filter((h) => h.estado === e).length;
  const tarjeta = (titulo, icono, valor, color) => html`<article class="bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 p-space-lg flex items-center gap-space-md">
    <span class="w-11 h-11 shrink-0 rounded inline-flex items-center justify-center ${color}"><span class="material-symbols-outlined">${icono}</span></span>
    <div><h3 class="text-label-sm uppercase text-on-surface-variant">${titulo}</h3><p class="text-headline-md text-primary tabular">${valor}</p></div>
  </article>`;
  pintar($('kpis'), html`
    ${tarjeta('Disponibles', 'check_circle', cuenta('Disponible'), 'bg-ok-tinte text-ok-texto')}
    ${tarjeta('Prestadas', 'assignment_ind', cuenta('Prestada'), 'bg-info-tinte text-info-texto')}
    ${tarjeta('Dañadas', 'build', cuenta('Dañada'), 'bg-peligro-tinte text-peligro-texto')}`);
}

function filtradas() {
  const q = estado.buscar;
  return estado.herramientas.filter((h) =>
    (!estado.fEstado || h.estado === estado.fEstado)
    && (!q || `${h.nombre} ${h.numero_serie || ''} ${h.prestada_a || ''} ${h.obra || ''}`.toLowerCase().includes(q)));
}

// Texto de "quién la tiene" cuando está prestada
const detallePrestamo = (h) => (h.id_prestamo
  ? html`<span class="text-on-surface">${h.prestada_a || '—'}</span><span class="block text-body-sm text-on-surface-variant">${h.obra || 'Sin obra'} · desde ${formatoFechaCorta(h.fecha_prestamo)}</span>`
  : html`<span class="text-on-surface-variant">—</span>`);

// Botones de cada herramienta: Prestar o Devolver (según su estado), Editar y Eliminar
function botones(h) {
  const principal = h.estado === 'Disponible'
    ? html`<button type="button" data-prestar="${h.id_herramienta}" class="h-12 md:h-10 px-space-md inline-flex items-center gap-1 rounded bg-primary-container hover:bg-nav text-white text-label-md" title="Prestar"><span class="material-symbols-outlined text-[18px]">assignment_ind</span>Prestar</button>`
    : h.id_prestamo
      ? html`<button type="button" data-devolver="${h.id_prestamo}" class="h-12 md:h-10 px-space-md inline-flex items-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-primary-container text-label-md" title="Registrar devolución"><span class="material-symbols-outlined text-[18px]">assignment_return</span>Devolver</button>`
      : '';
  return html`${principal}
    <button type="button" data-editar="${h.id_herramienta}" class="w-12 h-12 md:w-10 md:h-10 inline-flex items-center justify-center rounded border border-linea text-primary-container hover:bg-surface-container" aria-label="Editar ${h.nombre}" title="Editar"><span class="material-symbols-outlined">edit</span></button>
    <button type="button" data-eliminar="${h.id_herramienta}" class="w-12 h-12 md:w-10 md:h-10 inline-flex items-center justify-center rounded border border-linea text-peligro-texto hover:bg-peligro-tinte" aria-label="Eliminar ${h.nombre}" title="Eliminar"><span class="material-symbols-outlined">delete</span></button>`;
}

function pintarInventario() {
  const lista = filtradas();
  const total = estado.herramientas.length;
  $('inventario-info').textContent = total ? `Mostrando ${lista.length} de ${total} herramientas` : '';
  if (total === 0) { pintar($('inventario'), html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoVacio('Sin herramientas registradas', 'Registra la primera con el botón "Registrar herramienta".')}</div>`); return; }
  if (lista.length === 0) { pintar($('inventario'), html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoVacio('Sin resultados', 'Ninguna herramienta coincide con la búsqueda.')}</div>`); return; }

  pintar($('inventario'), html`
    <div class="hidden md:block bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 overflow-x-auto">
      <table class="tabla-sie w-full text-left">
        <thead class="bg-slate-50 border-b-2 border-linea"><tr class="text-label-sm uppercase text-archivo-texto">
          <th scope="col" class="px-space-lg py-space-sm">Herramienta</th>
          <th scope="col" class="px-space-md py-space-sm">No. de serie</th>
          <th scope="col" class="px-space-md py-space-sm">Estado</th>
          <th scope="col" class="px-space-md py-space-sm">Prestada a</th>
          <th scope="col" class="px-space-md py-space-sm"><span class="sr-only">Acciones</span></th>
        </tr></thead>
        <tbody>${lista.map((h) => html`<tr class="border-b border-linea last:border-0">
          <td class="px-space-lg py-space-sm text-title-md">${h.nombre}</td>
          <td class="px-space-md py-space-sm text-tabular-code whitespace-nowrap">${h.numero_serie || '—'}</td>
          <td class="px-space-md py-space-sm">${badgeEstado(h.estado)}</td>
          <td class="px-space-md py-space-sm text-body-md">${detallePrestamo(h)}</td>
          <td class="px-space-md py-space-sm"><div class="flex justify-end gap-space-xs">${botones(h)}</div></td>
        </tr>`)}</tbody>
      </table>
    </div>
    <ul class="md:hidden flex flex-col gap-space-sm">${lista.map((h) => html`<li class="bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 p-space-md flex flex-col gap-space-sm">
      <div class="flex items-start justify-between gap-space-sm"><p class="text-title-md text-on-surface break-words">${h.nombre}</p>${badgeEstado(h.estado)}</div>
      <p class="text-body-sm text-on-surface-variant tabular">Serie: ${h.numero_serie || '—'}</p>
      ${h.id_prestamo ? html`<p class="text-body-md">${detallePrestamo(h)}</p>` : ''}
      <div class="flex flex-wrap justify-end gap-space-xs">${botones(h)}</div>
    </li>`)}</ul>`);
}

/* =====================================================================
 * 3. LISTA DE PRÉSTAMOS
 * ===================================================================== */
function pintarPrestamos() {
  const lista = estado.prestamos;
  if (lista.length === 0) { pintar($('prestamos'), html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoVacio('Sin préstamos registrados')}</div>`); return; }
  const situacion = (p) => (p.fecha_devolucion
    ? badge(`Devuelta ${formatoFechaCorta(p.fecha_devolucion)}`, 'ok')
    : badge('Abierto', 'info', { punto: true }));
  const devolver = (p) => (p.fecha_devolucion ? '' : html`<button type="button" data-devolver="${p.id_prestamo}" class="h-12 md:h-10 px-space-md inline-flex items-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-primary-container text-label-md"><span class="material-symbols-outlined text-[18px]">assignment_return</span>Devolver</button>`);

  pintar($('prestamos'), html`
    <div class="hidden md:block bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 overflow-x-auto">
      <table class="tabla-sie w-full text-left">
        <thead class="bg-slate-50 border-b-2 border-linea"><tr class="text-label-sm uppercase text-archivo-texto">
          <th scope="col" class="px-space-lg py-space-sm">Herramienta</th>
          <th scope="col" class="px-space-md py-space-sm">Trabajador</th>
          <th scope="col" class="px-space-md py-space-sm">Obra</th>
          <th scope="col" class="px-space-md py-space-sm">Prestada el</th>
          <th scope="col" class="px-space-md py-space-sm">Situación</th>
          <th scope="col" class="px-space-md py-space-sm"><span class="sr-only">Acciones</span></th>
        </tr></thead>
        <tbody>${lista.map((p) => html`<tr class="border-b border-linea last:border-0">
          <td class="px-space-lg py-space-sm text-title-md">${p.herramienta}</td>
          <td class="px-space-md py-space-sm text-body-md">${p.trabajador || '—'}</td>
          <td class="px-space-md py-space-sm text-body-md">${p.obra || '—'}</td>
          <td class="px-space-md py-space-sm text-body-md whitespace-nowrap">${formatoFechaCorta(p.fecha_prestamo)}</td>
          <td class="px-space-md py-space-sm">${situacion(p)}</td>
          <td class="px-space-md py-space-sm text-right">${devolver(p)}</td>
        </tr>`)}</tbody>
      </table>
    </div>
    <ul class="md:hidden flex flex-col gap-space-sm">${lista.map((p) => html`<li class="bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 p-space-md flex flex-col gap-space-xs">
      <div class="flex items-start justify-between gap-space-sm"><p class="text-title-md text-on-surface break-words">${p.herramienta}</p>${situacion(p)}</div>
      <p class="text-body-sm text-on-surface-variant">${p.trabajador || '—'} · ${p.obra || '—'}</p>
      <p class="text-body-sm text-on-surface-variant">Prestada el ${formatoFechaCorta(p.fecha_prestamo)}</p>
      ${p.fecha_devolucion ? '' : html`<div class="flex justify-end">${devolver(p)}</div>`}
    </li>`)}</ul>`);
}

/* =====================================================================
 * 4. AYUDANTES DE FORMULARIOS
 * ===================================================================== */
let focoPrevio = null;

function abrir(idModal, idFoco) {
  focoPrevio = document.activeElement;
  $(idModal).classList.replace('hidden', 'flex');
  $(idFoco).focus();
}

function cerrar(idModal) {
  $(idModal).classList.replace('flex', 'hidden');
  focoPrevio?.focus();
}

// Muestra (o borra) el mensaje de error debajo de un campo
function marcar(id, mensaje) {
  const p = document.querySelector(`.error-campo[data-para="${id}"]`);
  if (p) { p.textContent = mensaje || ''; p.classList.toggle('hidden', !mensaje); }
  $(id).setAttribute('aria-invalid', mensaje ? 'true' : 'false');
  $(id).classList.toggle('border-peligro', Boolean(mensaje));
}

// Muestra el mensaje del servidor dentro del formulario sin cerrarlo
function errorEnFormulario(idCaja, mensaje) {
  pintar($(idCaja), html`<div class="flex items-start gap-space-sm p-space-md rounded border bg-peligro-tinte text-peligro-texto border-peligro-borde text-body-md">
    <span class="material-symbols-outlined text-[20px]">error</span><p class="flex-1">${mensaje}</p></div>`);
  $(idCaja).classList.remove('hidden');
}

// Llena un <select> conservando su primera opción ("Selecciona…")
function llenarSelect(sel, opciones) {
  sel.querySelectorAll('option:not([value=""])').forEach((o) => o.remove());
  opciones.forEach(([valor, texto]) => sel.add(new Option(texto, valor)));
}

/* =====================================================================
 * 5. ALTA Y EDICIÓN DE HERRAMIENTA
 * ===================================================================== */
function abrirHerramienta(h = null) {
  $('form-herramienta').reset();
  marcar('h-nombre', '');
  $('h-resultado').classList.add('hidden');
  estado.editando = h ? h.id_herramienta : null;
  $('mh-etiqueta').textContent = h ? 'Editar herramienta' : 'Nueva herramienta';
  $('mh-titulo').textContent = h ? h.nombre : 'Registrar herramienta';
  const prestada = Boolean(h && h.estado === 'Prestada');
  if (h) {
    $('h-nombre').value = h.nombre || '';
    $('h-serie').value = h.numero_serie || '';
    $('h-estado').value = h.estado || 'Disponible';
  }
  // Si está prestada, el estado se muestra bloqueado: solo la devolución lo cambia
  $('h-estado').disabled = prestada;
  $('h-estado-nota').classList.toggle('hidden', !prestada);
  abrir('modal-herramienta', 'h-nombre');
}

async function guardarHerramienta(e) {
  e.preventDefault();
  $('h-resultado').classList.add('hidden');
  const datos = { nombre: $('h-nombre').value.trim(), numero_serie: $('h-serie').value.trim() || null, estado: $('h-estado').value };
  marcar('h-nombre', datos.nombre ? '' : 'Escribe el nombre de la herramienta.');
  if (!datos.nombre) { $('h-nombre').focus(); return; }

  $('btn-guardar-herramienta').disabled = true;
  const r = estado.editando ? await api.actualizarHerramienta(estado.editando, datos) : await api.crearHerramienta(datos);
  $('btn-guardar-herramienta').disabled = false;
  if (!r.ok) { errorEnFormulario('h-resultado', r.error); return; }
  mostrarAviso(estado.editando ? 'Herramienta actualizada.' : 'Herramienta registrada.', 'ok');
  cerrar('modal-herramienta');
  await cargar();
}

async function eliminarHerramienta(id) {
  const h = estado.herramientas.find((x) => String(x.id_herramienta) === String(id));
  if (!h) return;
  const ok = await confirmar({
    titulo: '¿Eliminar esta herramienta?',
    mensaje: `Se borrará "${h.nombre}". Esta acción no se puede deshacer. Si ya tiene préstamos registrados no se podrá eliminar.`,
  });
  if (!ok) return;
  const r = await api.eliminarHerramienta(h.id_herramienta);
  if (!r.ok) { mostrarAviso(r.error, 'peligro'); return; }
  mostrarAviso('Herramienta eliminada.', 'ok');
  await cargar();
}

/* =====================================================================
 * 6. PRÉSTAMO Y DEVOLUCIÓN
 * ===================================================================== */
async function abrirPrestamo(idHerramienta = '') {
  const disponibles = estado.herramientas.filter((h) => h.estado === 'Disponible');
  if (disponibles.length === 0) { mostrarAviso('No hay herramientas disponibles para prestar.', 'proceso'); return; }

  // La primera vez trae trabajadores y obras; si fallan, avisa y no abre el formulario
  if (estado.personal.length === 0 || estado.obras.length === 0) {
    const error = await cargarCatalogos();
    if (error) { mostrarAviso(error, 'peligro'); return; }
  }

  $('form-prestamo').reset();
  ['p-herramienta', 'p-trabajador', 'p-obra'].forEach((id) => marcar(id, ''));
  $('p-resultado').classList.add('hidden');
  llenarSelect($('p-herramienta'), disponibles.map((h) => [String(h.id_herramienta), h.numero_serie ? `${h.nombre} (${h.numero_serie})` : h.nombre]));
  llenarSelect($('p-trabajador'), estado.personal.map((u) => [String(u.id_usuario), u.nombre]));
  llenarSelect($('p-obra'), estado.obras.filter((o) => o.estado !== 'Terminada').map((o) => [String(o.id_obra), o.nombre]));
  $('p-herramienta').value = String(idHerramienta);
  abrir('modal-prestamo', idHerramienta ? 'p-trabajador' : 'p-herramienta');
}

async function guardarPrestamo(e) {
  e.preventDefault();
  $('p-resultado').classList.add('hidden');
  const campos = { 'p-herramienta': 'Selecciona la herramienta.', 'p-trabajador': 'Selecciona al trabajador.', 'p-obra': 'Selecciona la obra.' };
  let primero = null;
  Object.entries(campos).forEach(([id, msg]) => {
    const falta = !$(id).value;
    marcar(id, falta ? msg : '');
    if (falta && !primero) primero = id;
  });
  if (primero) { $(primero).focus(); return; }

  $('btn-guardar-prestamo').disabled = true;
  const r = await api.prestarHerramienta({
    id_herramienta: Number($('p-herramienta').value), id_usuario: Number($('p-trabajador').value), id_obra: Number($('p-obra').value),
  });
  $('btn-guardar-prestamo').disabled = false;
  if (!r.ok) { errorEnFormulario('p-resultado', r.error); return; }
  mostrarAviso('Préstamo registrado.', 'ok');
  cerrar('modal-prestamo');
  await cargar();
}

async function devolver(idPrestamo) {
  const p = estado.prestamos.find((x) => String(x.id_prestamo) === String(idPrestamo))
    || estado.herramientas.find((x) => String(x.id_prestamo) === String(idPrestamo));
  const nombre = p ? (p.herramienta || p.nombre) : 'la herramienta';
  const ok = await confirmar({
    titulo: '¿Registrar devolución?', textoBoton: 'Registrar devolución', tono: 'info',
    mensaje: `${nombre} quedará como devuelta hoy y volverá a estar Disponible.`,
  });
  if (!ok) return;
  const r = await api.devolverPrestamo(idPrestamo);
  if (!r.ok) { mostrarAviso(r.error, 'peligro'); return; }
  mostrarAviso('Devolución registrada.', 'ok');
  await cargar();
}

/* =====================================================================
 * 7. ARRANQUE
 * ===================================================================== */
function iniciar() {
  if (!sesion) return;
  alReintentar($('inventario'), cargar);
  alReintentar($('prestamos'), cargar);

  $('f-buscar').addEventListener('input', (e) => { estado.buscar = e.target.value.trim().toLowerCase(); pintarInventario(); });
  $('f-estado').addEventListener('change', (e) => { estado.fEstado = e.target.value; pintarInventario(); });

  // Un solo "escucha" para los botones de inventario y préstamos
  const alClic = (e) => {
    const b = e.target.closest('[data-prestar], [data-devolver], [data-editar], [data-eliminar]');
    if (!b) return;
    if (b.dataset.prestar) abrirPrestamo(b.dataset.prestar);
    else if (b.dataset.devolver) devolver(b.dataset.devolver);
    else if (b.dataset.editar) abrirHerramienta(estado.herramientas.find((h) => String(h.id_herramienta) === b.dataset.editar));
    else if (b.dataset.eliminar) eliminarHerramienta(b.dataset.eliminar);
  };
  $('inventario').addEventListener('click', alClic);
  $('prestamos').addEventListener('click', alClic);

  $('btn-nueva').addEventListener('click', () => abrirHerramienta());
  $('btn-prestar').addEventListener('click', () => abrirPrestamo());
  $('form-herramienta').addEventListener('submit', guardarHerramienta);
  $('form-prestamo').addEventListener('submit', guardarPrestamo);

  // Cerrar modales: botones "Cancelar"/"X", clic en el fondo y tecla Escape
  ['modal-herramienta', 'modal-prestamo'].forEach((id) => {
    $(id).querySelectorAll('[data-cerrar-modal]').forEach((b) => b.addEventListener('click', () => cerrar(id)));
    $(id).addEventListener('click', (e) => { if (e.target === $(id)) cerrar(id); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    ['modal-herramienta', 'modal-prestamo'].forEach((id) => { if (!$(id).classList.contains('hidden')) cerrar(id); });
  });

  cargar();
}

iniciar();
