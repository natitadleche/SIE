/*
 * Flotilla de Vehículos (vehiculos.html) — solo JefeAdmin / Admin.
 *  - Asignaciones de un día (GET /api/asignaciones-vehiculo?fecha=…): hoy por defecto.
 *  - Asignar vehículo (POST /api/asignaciones-vehiculo) y quitar asignación (DELETE).
 *  - Flotilla con búsqueda; alta, edición y baja (POST / PUT / DELETE /api/vehiculos).
 * Estados: Disponible, En uso y En taller (los que ya pinta el dashboard).
 */
import { montarLayout } from '../layout.js';
import * as api from '../api.js';
import {
  html, pintar, badge, estadoCarga, estadoVacio, estadoError, alReintentar, mostrarAviso, confirmar,
  claveDia, esHoy, formatoFechaLarga,
} from '../utils.js';

const sesion = montarLayout('vehiculos', 'Flotilla de Vehículos');
const $ = (id) => document.getElementById(id);

// editando: id del vehículo que se está modificando (null = nuevo); fecha: día que se está viendo
const estado = { vehiculos: [], asignaciones: [], personal: [], obras: [], buscar: '', fecha: claveDia(), editando: null };

// Color de la etiqueta de cada estado (los mismos que usa el dashboard)
const TONO_ESTADO = { Disponible: 'ok', 'En uso': 'info', 'En taller': 'proceso' };
const badgeEstado = (e) => badge(e || 'Sin estado', TONO_ESTADO[e] || 'neutro');

const cajaCarga = (texto) => html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoCarga(texto)}</div>`;
const cajaError = (error) => html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoError(error)}</div>`;
const cajaVacia = (titulo, detalle) => html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoVacio(titulo, detalle)}</div>`;

/* =====================================================================
 * 1. CARGA DE DATOS
 * ===================================================================== */
async function cargarFlotilla() {
  pintar($('flotilla'), cajaCarga('Cargando vehículos…'));
  const r = await api.vehiculos();
  if (!r.ok) { $('flotilla-info').textContent = ''; pintar($('flotilla'), cajaError(r.error)); return; }
  estado.vehiculos = r.data;
  pintarFlotilla();
}

async function cargarAsignaciones() {
  $('asignaciones-fecha').textContent = `${esHoy(estado.fecha) ? 'Hoy, ' : ''}${formatoFechaLarga(estado.fecha)}`;
  pintar($('asignaciones'), cajaCarga('Cargando asignaciones…'));
  const r = await api.asignacionesVehiculo(estado.fecha);
  if (!r.ok) { pintar($('asignaciones'), cajaError(r.error)); return; }
  estado.asignaciones = r.data;
  pintarAsignaciones();
  pintarFlotilla(); // La flotilla muestra quién trae cada vehículo ese día
}

const cargar = () => Promise.all([cargarFlotilla(), cargarAsignaciones()]);

// Trae trabajadores y obras para el formulario de asignación (solo se necesitan al asignar)
async function cargarCatalogos() {
  const [ru, ro] = await Promise.all([api.personal(), api.obras()]);
  if (!ru.ok || !ro.ok) return (ru.ok ? ro : ru).error;
  estado.personal = ru.data;
  estado.obras = ro.data;
  return null;
}

/* =====================================================================
 * 2. ASIGNACIONES DEL DÍA
 * ===================================================================== */
// Agrupa las asignaciones del día por vehículo: un mismo vehículo puede ir a varias obras el mismo día
// (ej. obra A en la mañana y B en la tarde) y debe verse como UNA tarjeta con varios renglones.
function asignacionesPorVehiculo() {
  const grupos = new Map();
  estado.asignaciones.forEach((a) => {
    if (!grupos.has(a.id_vehiculo)) grupos.set(a.id_vehiculo, { placas: a.placas, modelo: a.modelo, viajes: [] });
    grupos.get(a.id_vehiculo).viajes.push(a);
  });
  return [...grupos.values()];
}

function pintarAsignaciones() {
  const grupos = asignacionesPorVehiculo();
  if (grupos.length === 0) {
    pintar($('asignaciones'), cajaVacia('Sin vehículos asignados este día', 'Usa "Asignar vehículo" para registrar quién maneja cada unidad.'));
    return;
  }
  pintar($('asignaciones'), html`<ul class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-sm md:gap-gutter">${grupos.map((g) => html`
    <li class="bg-surface-container-lowest border border-linea border-l-4 border-l-electrico rounded-lg shadow-elev-1 p-space-md flex flex-col gap-space-sm">
      <div class="flex items-start gap-space-md">
        <span class="w-11 h-11 shrink-0 rounded bg-surface-container text-primary-container inline-flex items-center justify-center"><span class="material-symbols-outlined">local_shipping</span></span>
        <div class="flex-1 min-w-0">
          <p class="text-title-md text-on-surface tabular">${g.placas}</p>
          <p class="text-body-sm text-on-surface-variant">${g.modelo || 'Sin modelo'}</p>
        </div>
        ${g.viajes.length > 1 ? badge(`${g.viajes.length} obras`, 'info') : ''}
      </div>
      <!-- Un renglón por obra a la que va el vehículo ese día, cada uno con su botón para quitarlo -->
      <ul class="flex flex-col divide-y divide-linea border-t border-linea">${g.viajes.map((a) => html`
        <li class="pt-space-sm pb-space-sm last:pb-0 flex items-start gap-space-sm">
          <div class="flex-1 min-w-0">
            <p class="text-body-md text-on-surface flex items-center gap-1"><span class="material-symbols-outlined text-[18px] text-apagado">person</span>${a.trabajador || '—'}</p>
            <p class="text-body-sm text-on-surface-variant flex items-start gap-1"><span class="material-symbols-outlined text-[18px] text-apagado">precision_manufacturing</span><span class="min-w-0 break-words">${a.obra || '—'}</span></p>
          </div>
          <button type="button" data-quitar="${a.id_asig_vehiculo}" class="w-12 h-12 md:w-10 md:h-10 shrink-0 inline-flex items-center justify-center rounded border border-linea text-peligro-texto hover:bg-peligro-tinte" aria-label="Quitar asignación de ${a.placas} a ${a.obra || 'la obra'}" title="Quitar esta asignación"><span class="material-symbols-outlined">link_off</span></button>
        </li>`)}</ul>
    </li>`)}</ul>`);
}

/* =====================================================================
 * 3. FLOTILLA
 * ===================================================================== */
function filtrados() {
  const q = estado.buscar;
  if (!q) return estado.vehiculos;
  return estado.vehiculos.filter((v) => `${v.placas} ${v.modelo || ''} ${v.estado || ''}`.toLowerCase().includes(q));
}

// Quién trae el vehículo el día que se está viendo (si fue a varias obras con distintos conductores, los junta sin repetir)
const conductoresDelDia = (v) => {
  const nombres = [...new Set(estado.asignaciones.filter((a) => a.id_vehiculo === v.id_vehiculo).map((a) => a.trabajador || '—'))];
  return nombres.length ? nombres.join(', ') : '—';
};

function botones(v) {
  return html`<button type="button" data-editar="${v.id_vehiculo}" class="w-12 h-12 md:w-10 md:h-10 inline-flex items-center justify-center rounded border border-linea text-primary-container hover:bg-surface-container" aria-label="Editar ${v.placas}" title="Editar"><span class="material-symbols-outlined">edit</span></button>
    <button type="button" data-eliminar="${v.id_vehiculo}" class="w-12 h-12 md:w-10 md:h-10 inline-flex items-center justify-center rounded border border-linea text-peligro-texto hover:bg-peligro-tinte" aria-label="Eliminar ${v.placas}" title="Eliminar"><span class="material-symbols-outlined">delete</span></button>`;
}

function pintarFlotilla() {
  const lista = filtrados();
  const total = estado.vehiculos.length;
  $('flotilla-info').textContent = total ? `Mostrando ${lista.length} de ${total} vehículos` : '';
  if (total === 0) { pintar($('flotilla'), cajaVacia('Sin vehículos registrados', 'Registra el primero con el botón "Registrar vehículo".')); return; }
  if (lista.length === 0) { pintar($('flotilla'), cajaVacia('Sin resultados', 'Ningún vehículo coincide con la búsqueda.')); return; }
  const etiquetaDia = esHoy(estado.fecha) ? 'Hoy' : 'Ese día';

  pintar($('flotilla'), html`
    <div class="hidden md:block bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 overflow-x-auto">
      <table class="tabla-sie w-full text-left">
        <thead class="bg-slate-50 border-b-2 border-linea"><tr class="text-label-sm uppercase text-archivo-texto">
          <th scope="col" class="px-space-lg py-space-sm">Placas</th>
          <th scope="col" class="px-space-md py-space-sm">Modelo</th>
          <th scope="col" class="px-space-md py-space-sm">Estado</th>
          <th scope="col" class="px-space-md py-space-sm">${etiquetaDia} lo maneja</th>
          <th scope="col" class="px-space-md py-space-sm"><span class="sr-only">Acciones</span></th>
        </tr></thead>
        <tbody>${lista.map((v) => html`<tr class="border-b border-linea last:border-0">
          <td class="px-space-lg py-space-sm text-tabular-code text-title-md whitespace-nowrap">${v.placas}</td>
          <td class="px-space-md py-space-sm text-body-md">${v.modelo || '—'}</td>
          <td class="px-space-md py-space-sm">${badgeEstado(v.estado)}</td>
          <td class="px-space-md py-space-sm text-body-md">${conductoresDelDia(v)}</td>
          <td class="px-space-md py-space-sm"><div class="flex justify-end gap-space-xs">${botones(v)}</div></td>
        </tr>`)}</tbody>
      </table>
    </div>
    <ul class="md:hidden flex flex-col gap-space-sm">${lista.map((v) => html`<li class="bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 p-space-md flex flex-col gap-space-xs">
      <div class="flex items-start justify-between gap-space-sm"><p class="text-title-md text-on-surface tabular">${v.placas}</p>${badgeEstado(v.estado)}</div>
      <p class="text-body-sm text-on-surface-variant">${v.modelo || 'Sin modelo'}</p>
      <p class="text-body-sm text-on-surface-variant">${etiquetaDia} lo maneja: <span class="text-on-surface">${conductoresDelDia(v)}</span></p>
      <div class="flex justify-end gap-space-xs">${botones(v)}</div>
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
 * 5. ALTA, EDICIÓN Y BAJA DE VEHÍCULO
 * ===================================================================== */
function abrirVehiculo(v = null) {
  $('form-vehiculo').reset();
  marcar('v-placas', '');
  $('v-resultado').classList.add('hidden');
  estado.editando = v ? v.id_vehiculo : null;
  $('mv-etiqueta').textContent = v ? 'Editar vehículo' : 'Nuevo vehículo';
  $('mv-titulo').textContent = v ? v.placas : 'Registrar vehículo';
  if (v) {
    $('v-placas').value = v.placas || '';
    $('v-modelo').value = v.modelo || '';
    $('v-estado').value = v.estado || 'Disponible';
  }
  abrir('modal-vehiculo', 'v-placas');
}

async function guardarVehiculo(e) {
  e.preventDefault();
  $('v-resultado').classList.add('hidden');
  const datos = { placas: $('v-placas').value.trim().toUpperCase(), modelo: $('v-modelo').value.trim() || null, estado: $('v-estado').value };
  const error = !datos.placas ? 'Escribe las placas.' : !/^[A-Z0-9-]+$/.test(datos.placas) ? 'Usa solo letras, números y guiones.' : '';
  marcar('v-placas', error);
  if (error) { $('v-placas').focus(); return; }

  $('btn-guardar-vehiculo').disabled = true;
  const r = estado.editando ? await api.actualizarVehiculo(estado.editando, datos) : await api.crearVehiculo(datos);
  $('btn-guardar-vehiculo').disabled = false;
  if (!r.ok) { errorEnFormulario('v-resultado', r.error); return; }
  mostrarAviso(estado.editando ? 'Vehículo actualizado.' : 'Vehículo registrado.', 'ok');
  cerrar('modal-vehiculo');
  await cargarFlotilla();
}

async function eliminarVehiculo(id) {
  const v = estado.vehiculos.find((x) => String(x.id_vehiculo) === String(id));
  if (!v) return;
  const ok = await confirmar({
    titulo: '¿Eliminar este vehículo?',
    mensaje: `Se borrará el vehículo ${v.placas}. Esta acción no se puede deshacer. Si ya tiene asignaciones registradas no se podrá eliminar.`,
  });
  if (!ok) return;
  const r = await api.eliminarVehiculo(v.id_vehiculo);
  if (!r.ok) { mostrarAviso(r.error, 'peligro'); return; }
  mostrarAviso('Vehículo eliminado.', 'ok');
  await cargarFlotilla();
}

/* =====================================================================
 * 6. ASIGNAR Y QUITAR ASIGNACIÓN
 * ===================================================================== */
async function abrirAsignacion() {
  if (estado.personal.length === 0 || estado.obras.length === 0) {
    const error = await cargarCatalogos();
    if (error) { mostrarAviso(error, 'peligro'); return; }
  }
  $('form-asignacion').reset();
  ['a-vehiculo', 'a-trabajador', 'a-obra', 'a-fecha'].forEach((id) => marcar(id, ''));
  $('a-resultado').classList.add('hidden');
  llenarSelect($('a-vehiculo'), estado.vehiculos.filter((v) => v.estado !== 'En taller')
    .map((v) => [String(v.id_vehiculo), v.modelo ? `${v.placas} · ${v.modelo}` : v.placas]));
  llenarSelect($('a-trabajador'), estado.personal.filter((u) => Number(u.sabe_manejar) === 1).map((u) => [String(u.id_usuario), u.nombre]));
  llenarSelect($('a-obra'), estado.obras.filter((o) => o.estado !== 'Terminada').map((o) => [String(o.id_obra), o.nombre]));
  $('a-fecha').value = estado.fecha; // Propone el día que se está viendo
  abrir('modal-asignacion', 'a-vehiculo');
}

async function guardarAsignacion(e) {
  e.preventDefault();
  $('a-resultado').classList.add('hidden');
  const campos = { 'a-vehiculo': 'Selecciona el vehículo.', 'a-trabajador': 'Selecciona al conductor.', 'a-obra': 'Selecciona la obra.', 'a-fecha': 'Indica la fecha.' };
  let primero = null;
  Object.entries(campos).forEach(([id, msg]) => {
    const falta = !$(id).value;
    marcar(id, falta ? msg : '');
    if (falta && !primero) primero = id;
  });
  if (primero) { $(primero).focus(); return; }

  const datos = {
    id_vehiculo: Number($('a-vehiculo').value), id_usuario: Number($('a-trabajador').value),
    id_obra: Number($('a-obra').value), fecha: $('a-fecha').value,
  };
  $('btn-guardar-asignacion').disabled = true;
  const r = await api.asignarVehiculo(datos);
  $('btn-guardar-asignacion').disabled = false;
  if (!r.ok) { errorEnFormulario('a-resultado', r.error); return; }
  mostrarAviso('Vehículo asignado.', 'ok');
  cerrar('modal-asignacion');
  // Muestra el día en el que se acaba de asignar
  estado.fecha = datos.fecha;
  $('f-fecha').value = datos.fecha;
  await cargarAsignaciones();
}

async function quitarAsignacion(id) {
  const a = estado.asignaciones.find((x) => String(x.id_asig_vehiculo) === String(id));
  const ok = await confirmar({
    titulo: '¿Quitar esta asignación?', textoBoton: 'Quitar',
    mensaje: a ? `${a.trabajador || 'El trabajador'} ya no tendrá asignado el vehículo ${a.placas} ese día.` : 'Se quitará la asignación.',
  });
  if (!ok) return;
  const r = await api.quitarAsignacionVehiculo(id);
  if (!r.ok) { mostrarAviso(r.error, 'peligro'); return; }
  mostrarAviso('Asignación eliminada.', 'ok');
  await cargarAsignaciones();
}

/* =====================================================================
 * 7. ARRANQUE
 * ===================================================================== */
function iniciar() {
  if (!sesion) return;
  alReintentar($('flotilla'), cargarFlotilla);
  alReintentar($('asignaciones'), cargarAsignaciones);

  $('f-fecha').value = estado.fecha;
  $('f-fecha').addEventListener('change', (e) => {
    if (!e.target.value) { e.target.value = estado.fecha; return; } // No deja el día vacío
    estado.fecha = e.target.value;
    cargarAsignaciones();
  });
  $('f-buscar').addEventListener('input', (e) => { estado.buscar = e.target.value.trim().toLowerCase(); pintarFlotilla(); });

  $('flotilla').addEventListener('click', (e) => {
    const b = e.target.closest('[data-editar], [data-eliminar]');
    if (!b) return;
    if (b.dataset.editar) abrirVehiculo(estado.vehiculos.find((v) => String(v.id_vehiculo) === b.dataset.editar));
    else eliminarVehiculo(b.dataset.eliminar);
  });
  $('asignaciones').addEventListener('click', (e) => {
    const b = e.target.closest('[data-quitar]');
    if (b) quitarAsignacion(b.dataset.quitar);
  });

  $('btn-nuevo').addEventListener('click', () => abrirVehiculo());
  $('btn-asignar').addEventListener('click', abrirAsignacion);
  $('form-vehiculo').addEventListener('submit', guardarVehiculo);
  $('form-asignacion').addEventListener('submit', guardarAsignacion);
  $('v-placas').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase(); });

  // Cerrar modales: botones "Cancelar"/"X", clic en el fondo y tecla Escape
  ['modal-vehiculo', 'modal-asignacion'].forEach((id) => {
    $(id).querySelectorAll('[data-cerrar-modal]').forEach((b) => b.addEventListener('click', () => cerrar(id)));
    $(id).addEventListener('click', (e) => { if (e.target === $(id)) cerrar(id); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    ['modal-vehiculo', 'modal-asignacion'].forEach((id) => { if (!$(id).classList.contains('hidden')) cerrar(id); });
  });

  cargar();
}

iniciar();
