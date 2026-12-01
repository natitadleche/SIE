/*
 * Materiales (materiales.html) — solo JefeAdmin / Admin.
 *  - Usos recientes (GET /api/uso-materiales) con opción de borrar un registro capturado por error.
 *  - Registrar uso en obra (POST /api/uso-materiales): cantidad mayor que 0 y fecha no futura.
 *  - Catálogo con búsqueda; alta, edición y baja (POST / PUT / DELETE /api/materiales).
 * El consumo del mes (GET /api/materiales/consumo-mes) se muestra en el dashboard.
 */
import { montarLayout } from '../layout.js';
import * as api from '../api.js';
import {
  html, pintar, estadoCarga, estadoVacio, estadoError, alReintentar, mostrarAviso, confirmar, formatoFechaCorta, claveDia,
} from '../utils.js';

const sesion = montarLayout('materiales', 'Materiales');
const $ = (id) => document.getElementById(id);

// editando: id del material que se está modificando (null = nuevo)
const estado = { materiales: [], usos: [], obras: [], buscar: '', editando: null };

// Muestra una cantidad con separador de miles y hasta 2 decimales (ej. 1,250.5)
const cantidad = (n) => Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 });

const cajaCarga = (texto) => html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoCarga(texto)}</div>`;
const cajaError = (error) => html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoError(error)}</div>`;
const cajaVacia = (titulo, detalle) => html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoVacio(titulo, detalle)}</div>`;

/* =====================================================================
 * 1. CARGA DE DATOS
 * ===================================================================== */
async function cargarCatalogo() {
  pintar($('catalogo'), cajaCarga('Cargando materiales…'));
  const r = await api.materiales();
  if (!r.ok) { $('catalogo-info').textContent = ''; pintar($('catalogo'), cajaError(r.error)); return; }
  estado.materiales = r.data;
  pintarCatalogo();
}

async function cargarUsos() {
  pintar($('usos'), cajaCarga('Cargando usos…'));
  const r = await api.usosMaterial();
  if (!r.ok) { pintar($('usos'), cajaError(r.error)); return; }
  estado.usos = r.data;
  pintarUsos();
}

const cargar = () => Promise.all([cargarCatalogo(), cargarUsos()]);

/* =====================================================================
 * 2. USOS RECIENTES
 * ===================================================================== */
function pintarUsos() {
  const lista = estado.usos;
  if (lista.length === 0) { pintar($('usos'), cajaVacia('Sin usos registrados', 'Usa "Registrar uso en obra" para anotar lo que se gasta.')); return; }
  const quitar = (u) => html`<button type="button" data-quitar-uso="${u.id_uso_material}" class="w-12 h-12 md:w-10 md:h-10 shrink-0 inline-flex items-center justify-center rounded border border-linea text-peligro-texto hover:bg-peligro-tinte" aria-label="Eliminar registro de ${u.material}" title="Eliminar registro"><span class="material-symbols-outlined">delete</span></button>`;

  pintar($('usos'), html`
    <div class="hidden md:block bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 overflow-x-auto">
      <table class="tabla-sie w-full text-left">
        <thead class="bg-slate-50 border-b-2 border-linea"><tr class="text-label-sm uppercase text-archivo-texto">
          <th scope="col" class="px-space-lg py-space-sm">Fecha</th>
          <th scope="col" class="px-space-md py-space-sm">Material</th>
          <th scope="col" class="px-space-md py-space-sm text-right">Cantidad</th>
          <th scope="col" class="px-space-md py-space-sm">Obra</th>
          <th scope="col" class="px-space-md py-space-sm"><span class="sr-only">Acciones</span></th>
        </tr></thead>
        <tbody>${lista.map((u) => html`<tr class="border-b border-linea last:border-0">
          <td class="px-space-lg py-space-sm text-body-md whitespace-nowrap">${formatoFechaCorta(u.fecha)}</td>
          <td class="px-space-md py-space-sm text-title-md">${u.material}</td>
          <td class="px-space-md py-space-sm text-right whitespace-nowrap"><span class="text-tabular-code">${cantidad(u.cantidad)}</span> <span class="text-body-sm text-on-surface-variant">${u.unidad || ''}</span></td>
          <td class="px-space-md py-space-sm text-body-md">${u.obra || '—'}</td>
          <td class="px-space-md py-space-sm text-right">${quitar(u)}</td>
        </tr>`)}</tbody>
      </table>
    </div>
    <ul class="md:hidden flex flex-col gap-space-sm">${lista.map((u) => html`<li class="bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 p-space-md flex items-start gap-space-sm">
      <div class="flex-1 min-w-0">
        <p class="text-title-md text-on-surface break-words">${u.material}</p>
        <p class="text-body-md"><strong class="tabular">${cantidad(u.cantidad)}</strong> <span class="text-on-surface-variant">${u.unidad || ''}</span></p>
        <p class="text-body-sm text-on-surface-variant break-words">${u.obra || '—'}</p>
        <p class="text-body-sm text-on-surface-variant">${formatoFechaCorta(u.fecha)}</p>
      </div>${quitar(u)}
    </li>`)}</ul>`);
}

/* =====================================================================
 * 3. CATÁLOGO
 * ===================================================================== */
function filtrados() {
  const q = estado.buscar;
  if (!q) return estado.materiales;
  return estado.materiales.filter((m) => `${m.nombre} ${m.descripcion || ''} ${m.unidad_medida || ''}`.toLowerCase().includes(q));
}

// Resumen de uso: "2 usos · 650 m en total"
const resumenUso = (m) => (Number(m.usos)
  ? `${m.usos} ${Number(m.usos) === 1 ? 'uso' : 'usos'} · ${cantidad(m.cantidad_total)} ${m.unidad_medida || ''} en total`
  : 'Sin usos');

function botones(m) {
  return html`<button type="button" data-usar="${m.id_material}" class="h-12 md:h-10 px-space-md inline-flex items-center gap-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-primary-container text-label-md" title="Registrar uso de este material"><span class="material-symbols-outlined text-[18px]">playlist_add</span>Usar</button>
    <button type="button" data-editar="${m.id_material}" class="w-12 h-12 md:w-10 md:h-10 inline-flex items-center justify-center rounded border border-linea text-primary-container hover:bg-surface-container" aria-label="Editar ${m.nombre}" title="Editar"><span class="material-symbols-outlined">edit</span></button>
    <button type="button" data-eliminar="${m.id_material}" class="w-12 h-12 md:w-10 md:h-10 inline-flex items-center justify-center rounded border border-linea text-peligro-texto hover:bg-peligro-tinte" aria-label="Eliminar ${m.nombre}" title="Eliminar"><span class="material-symbols-outlined">delete</span></button>`;
}

function pintarCatalogo() {
  const lista = filtrados();
  const total = estado.materiales.length;
  $('catalogo-info').textContent = total ? `Mostrando ${lista.length} de ${total} materiales` : '';
  if (total === 0) { pintar($('catalogo'), cajaVacia('Sin materiales registrados', 'Registra el primero con el botón "Registrar material".')); return; }
  if (lista.length === 0) { pintar($('catalogo'), cajaVacia('Sin resultados', 'Ningún material coincide con la búsqueda.')); return; }

  pintar($('catalogo'), html`
    <div class="hidden md:block bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 overflow-x-auto">
      <table class="tabla-sie w-full text-left">
        <thead class="bg-slate-50 border-b-2 border-linea"><tr class="text-label-sm uppercase text-archivo-texto">
          <th scope="col" class="px-space-lg py-space-sm">Material</th>
          <th scope="col" class="px-space-md py-space-sm">Unidad</th>
          <th scope="col" class="px-space-md py-space-sm">Uso registrado</th>
          <th scope="col" class="px-space-md py-space-sm"><span class="sr-only">Acciones</span></th>
        </tr></thead>
        <tbody>${lista.map((m) => html`<tr class="border-b border-linea last:border-0">
          <td class="px-space-lg py-space-sm"><p class="text-title-md">${m.nombre}</p>${m.descripcion ? html`<p class="text-body-sm text-on-surface-variant">${m.descripcion}</p>` : ''}</td>
          <td class="px-space-md py-space-sm text-body-md">${m.unidad_medida || '—'}</td>
          <td class="px-space-md py-space-sm text-body-md whitespace-nowrap">${resumenUso(m)}</td>
          <td class="px-space-md py-space-sm"><div class="flex justify-end gap-space-xs">${botones(m)}</div></td>
        </tr>`)}</tbody>
      </table>
    </div>
    <ul class="md:hidden flex flex-col gap-space-sm">${lista.map((m) => html`<li class="bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 p-space-md flex flex-col gap-space-xs">
      <p class="text-title-md text-on-surface break-words">${m.nombre}</p>
      ${m.descripcion ? html`<p class="text-body-sm text-on-surface-variant">${m.descripcion}</p>` : ''}
      <p class="text-body-sm text-on-surface-variant">Unidad: <span class="text-on-surface">${m.unidad_medida || '—'}</span> · ${resumenUso(m)}</p>
      <div class="flex flex-wrap justify-end gap-space-xs">${botones(m)}</div>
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
 * 5. ALTA, EDICIÓN Y BAJA DE MATERIAL
 * ===================================================================== */
function abrirMaterial(m = null) {
  $('form-material').reset();
  marcar('m-nombre', '');
  $('m-resultado').classList.add('hidden');
  estado.editando = m ? m.id_material : null;
  $('mm-etiqueta').textContent = m ? 'Editar material' : 'Nuevo material';
  $('mm-titulo').textContent = m ? m.nombre : 'Registrar material';
  if (m) {
    $('m-nombre').value = m.nombre || '';
    $('m-unidad').value = m.unidad_medida || '';
    $('m-descripcion').value = m.descripcion || '';
  }
  abrir('modal-material', 'm-nombre');
}

async function guardarMaterial(e) {
  e.preventDefault();
  $('m-resultado').classList.add('hidden');
  const datos = {
    nombre: $('m-nombre').value.trim(),
    unidad_medida: $('m-unidad').value.trim() || null,
    descripcion: $('m-descripcion').value.trim() || null,
  };
  marcar('m-nombre', datos.nombre ? '' : 'Escribe el nombre del material.');
  if (!datos.nombre) { $('m-nombre').focus(); return; }

  $('btn-guardar-material').disabled = true;
  const r = estado.editando ? await api.actualizarMaterial(estado.editando, datos) : await api.crearMaterial(datos);
  $('btn-guardar-material').disabled = false;
  if (!r.ok) { errorEnFormulario('m-resultado', r.error); return; }
  mostrarAviso(estado.editando ? 'Material actualizado.' : 'Material registrado.', 'ok');
  cerrar('modal-material');
  await cargar();
}

async function eliminarMaterial(id) {
  const m = estado.materiales.find((x) => String(x.id_material) === String(id));
  if (!m) return;
  const ok = await confirmar({
    titulo: '¿Eliminar este material?',
    mensaje: `Se borrará "${m.nombre}" del catálogo. Esta acción no se puede deshacer. Si ya se usó en alguna obra no se podrá eliminar.`,
  });
  if (!ok) return;
  const r = await api.eliminarMaterial(m.id_material);
  if (!r.ok) { mostrarAviso(r.error, 'peligro'); return; }
  mostrarAviso('Material eliminado.', 'ok');
  await cargarCatalogo();
}

/* =====================================================================
 * 6. REGISTRAR Y BORRAR USOS
 * ===================================================================== */

// Muestra junto a la cantidad la unidad del material elegido (m, pza, tramo…)
function actualizarUnidad() {
  const m = estado.materiales.find((x) => String(x.id_material) === $('u-material').value);
  $('u-unidad').textContent = m?.unidad_medida || '—';
}

async function abrirUso(idMaterial = '') {
  if (estado.materiales.length === 0) { mostrarAviso('Primero registra al menos un material en el catálogo.', 'proceso'); return; }
  // La primera vez trae las obras; si falla, avisa y no abre el formulario
  if (estado.obras.length === 0) {
    const r = await api.obras();
    if (!r.ok) { mostrarAviso(r.error, 'peligro'); return; }
    estado.obras = r.data;
  }
  $('form-uso').reset();
  ['u-obra', 'u-material', 'u-cantidad', 'u-fecha'].forEach((id) => marcar(id, ''));
  $('u-resultado').classList.add('hidden');
  // Las obras terminadas también aparecen (puede registrarse tarde lo que se usó), marcadas para distinguirlas
  llenarSelect($('u-obra'), estado.obras.map((o) => [String(o.id_obra), o.estado === 'Terminada' ? `${o.nombre} (terminada)` : o.nombre]));
  llenarSelect($('u-material'), estado.materiales.map((m) => [String(m.id_material), m.nombre]));
  $('u-material').value = String(idMaterial);
  actualizarUnidad();
  const hoy = claveDia();
  $('u-fecha').value = hoy;
  $('u-fecha').max = hoy; // El calendario no deja elegir días futuros
  abrir('modal-uso', 'u-obra');
}

async function guardarUso(e) {
  e.preventDefault();
  $('u-resultado').classList.add('hidden');
  const cant = Number($('u-cantidad').value);
  const fecha = $('u-fecha').value;
  const errores = {
    'u-obra': !$('u-obra').value ? 'Selecciona la obra.' : '',
    'u-material': !$('u-material').value ? 'Selecciona el material.' : '',
    'u-cantidad': $('u-cantidad').value === '' ? 'Escribe la cantidad.'
      : !(Math.round(cant * 100) / 100 > 0) ? 'La cantidad debe ser mayor que 0 (mínimo 0.01).'
        : cant > 99999999.99 ? 'La cantidad es demasiado grande.' : '',
    'u-fecha': !fecha ? 'Indica la fecha.' : fecha > claveDia() ? 'La fecha no puede ser futura.' : '',
  };
  Object.entries(errores).forEach(([id, m]) => marcar(id, m));
  const primero = Object.keys(errores).find((id) => errores[id]);
  if (primero) { $(primero).focus(); return; }

  $('btn-guardar-uso').disabled = true;
  const r = await api.registrarUsoMaterial({
    id_obra: Number($('u-obra').value), id_material: Number($('u-material').value), cantidad: cant, fecha,
  });
  $('btn-guardar-uso').disabled = false;
  if (!r.ok) { errorEnFormulario('u-resultado', r.error); return; }
  mostrarAviso('Uso de material registrado.', 'ok');
  cerrar('modal-uso');
  await cargar(); // También cambia el resumen de uso en el catálogo
}

async function quitarUso(id) {
  const u = estado.usos.find((x) => String(x.id_uso_material) === String(id));
  const ok = await confirmar({
    titulo: '¿Eliminar este registro de uso?',
    mensaje: u ? `Se borrará el registro de ${cantidad(u.cantidad)} ${u.unidad || ''} de "${u.material}" del ${formatoFechaCorta(u.fecha)}.` : 'Se borrará el registro.',
  });
  if (!ok) return;
  const r = await api.eliminarUsoMaterial(id);
  if (!r.ok) { mostrarAviso(r.error, 'peligro'); return; }
  mostrarAviso('Registro de uso eliminado.', 'ok');
  await cargar();
}

/* =====================================================================
 * 7. ARRANQUE
 * ===================================================================== */
function iniciar() {
  if (!sesion) return;
  alReintentar($('catalogo'), cargarCatalogo);
  alReintentar($('usos'), cargarUsos);

  $('f-buscar').addEventListener('input', (e) => { estado.buscar = e.target.value.trim().toLowerCase(); pintarCatalogo(); });
  $('catalogo').addEventListener('click', (e) => {
    const b = e.target.closest('[data-usar], [data-editar], [data-eliminar]');
    if (!b) return;
    if (b.dataset.usar) abrirUso(b.dataset.usar);
    else if (b.dataset.editar) abrirMaterial(estado.materiales.find((m) => String(m.id_material) === b.dataset.editar));
    else eliminarMaterial(b.dataset.eliminar);
  });
  $('usos').addEventListener('click', (e) => {
    const b = e.target.closest('[data-quitar-uso]');
    if (b) quitarUso(b.dataset.quitarUso);
  });

  $('btn-nuevo').addEventListener('click', () => abrirMaterial());
  $('btn-uso').addEventListener('click', () => abrirUso());
  $('form-material').addEventListener('submit', guardarMaterial);
  $('form-uso').addEventListener('submit', guardarUso);
  $('u-material').addEventListener('change', actualizarUnidad);

  // Cerrar modales: botones "Cancelar"/"X", clic en el fondo y tecla Escape
  ['modal-material', 'modal-uso'].forEach((id) => {
    $(id).querySelectorAll('[data-cerrar-modal]').forEach((b) => b.addEventListener('click', () => cerrar(id)));
    $(id).addEventListener('click', (e) => { if (e.target === $(id)) cerrar(id); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    ['modal-material', 'modal-uso'].forEach((id) => { if (!$(id).classList.contains('hidden')) cerrar(id); });
  });

  cargar();
}

iniciar();
