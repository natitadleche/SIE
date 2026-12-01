/*
 * Clientes (clientes.html) — solo JefeAdmin / Admin.
 *  - Listado con búsqueda (GET /api/clientes, incluye cuántas obras tiene cada cliente).
 *  - Alta y edición en el mismo formulario (POST / PUT /api/clientes).
 *  - Eliminar pide confirmación; si el cliente tiene obras el servidor responde 409 y se muestra el motivo.
 * En escritorio se muestra una tabla; en celular, tarjetas.
 */
import { montarLayout } from '../layout.js';
import * as api from '../api.js';
import { html, pintar, estadoCarga, estadoVacio, estadoError, alReintentar, mostrarAviso, confirmar } from '../utils.js';

const sesion = montarLayout('clientes', 'Clientes');
const $ = (id) => document.getElementById(id);

// editando: id del cliente que se está modificando (null = cliente nuevo)
const estado = { clientes: [], buscar: '', editando: null };

/* =====================================================================
 * 1. CARGA Y LISTADO
 * ===================================================================== */
async function cargar() {
  pintar($('listado'), html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoCarga('Cargando clientes…')}</div>`);
  const r = await api.clientes();
  if (!r.ok) {
    $('listado-info').textContent = '';
    pintar($('listado'), html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoError(r.error)}</div>`);
    return;
  }
  estado.clientes = r.data;
  pintarListado();
}

// Aplica la búsqueda sobre nombre, RFC, teléfono y giro
function filtrados() {
  const q = estado.buscar;
  if (!q) return estado.clientes;
  return estado.clientes.filter((c) =>
    `${c.nombre} ${c.rfc || ''} ${c.telefono || ''} ${c.giro_comercial || ''}`.toLowerCase().includes(q));
}

// Texto "N obras" con enlace al listado de obras filtrado por ese cliente
function enlaceObras(c) {
  const n = Number(c.total_obras || 0);
  const texto = `${n} ${n === 1 ? 'obra' : 'obras'}`;
  return n > 0
    ? html`<a href="obras.html?cliente=${c.id_cliente}" class="text-primary-container underline underline-offset-2 hover:text-nav">${texto}</a>`
    : html`<span class="text-on-surface-variant">${texto}</span>`;
}

// Botones de "Editar" y "Eliminar" de cada cliente
function botones(c) {
  return html`<button type="button" data-editar="${c.id_cliente}" class="w-12 h-12 md:w-10 md:h-10 inline-flex items-center justify-center rounded border border-linea text-primary-container hover:bg-surface-container" aria-label="Editar ${c.nombre}" title="Editar"><span class="material-symbols-outlined">edit</span></button>
    <button type="button" data-eliminar="${c.id_cliente}" class="w-12 h-12 md:w-10 md:h-10 inline-flex items-center justify-center rounded border border-linea text-peligro-texto hover:bg-peligro-tinte" aria-label="Eliminar ${c.nombre}" title="Eliminar"><span class="material-symbols-outlined">delete</span></button>`;
}

function pintarListado() {
  const lista = filtrados();
  const total = estado.clientes.length;
  pintar($('conteo'), total ? html`<span class="px-2 py-0.5 rounded-full bg-primary-container text-white text-label-md align-middle">${total}</span>` : '');
  $('listado-info').textContent = total ? `Mostrando ${lista.length} de ${total} clientes` : '';

  if (total === 0) {
    pintar($('listado'), html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoVacio('Sin clientes registrados', 'Registra el primero con el botón "Registrar cliente".')}</div>`);
    return;
  }
  if (lista.length === 0) {
    pintar($('listado'), html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoVacio('Sin resultados', 'Ningún cliente coincide con la búsqueda.')}</div>`);
    return;
  }

  pintar($('listado'), html`
    <!-- Escritorio: tabla -->
    <div class="hidden md:block bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 overflow-x-auto">
      <table class="tabla-sie w-full text-left">
        <thead class="bg-slate-50 border-b-2 border-linea"><tr class="text-label-sm uppercase text-archivo-texto">
          <th scope="col" class="px-space-lg py-space-sm">Cliente</th>
          <th scope="col" class="px-space-md py-space-sm">RFC</th>
          <th scope="col" class="px-space-md py-space-sm">Teléfono</th>
          <th scope="col" class="px-space-md py-space-sm">Giro comercial</th>
          <th scope="col" class="px-space-md py-space-sm">Obras</th>
          <th scope="col" class="px-space-md py-space-sm"><span class="sr-only">Acciones</span></th>
        </tr></thead>
        <tbody>${lista.map((c) => html`<tr class="border-b border-linea last:border-0">
          <td class="px-space-lg py-space-sm text-title-md">${c.nombre}</td>
          <td class="px-space-md py-space-sm text-tabular-code whitespace-nowrap">${c.rfc || '—'}</td>
          <td class="px-space-md py-space-sm text-body-md tabular whitespace-nowrap">${c.telefono || '—'}</td>
          <td class="px-space-md py-space-sm text-body-md">${c.giro_comercial || '—'}</td>
          <td class="px-space-md py-space-sm text-body-md whitespace-nowrap">${enlaceObras(c)}</td>
          <td class="px-space-md py-space-sm"><div class="flex justify-end gap-space-xs">${botones(c)}</div></td>
        </tr>`)}</tbody>
      </table>
    </div>
    <!-- Celular: tarjetas -->
    <ul class="md:hidden flex flex-col gap-space-sm">${lista.map((c) => html`<li class="bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 p-space-md flex flex-col gap-space-sm">
      <p class="text-title-md text-on-surface break-words">${c.nombre}</p>
      <dl class="grid grid-cols-2 gap-x-space-md gap-y-1 text-body-sm">
        <div><dt class="text-label-sm uppercase text-on-surface-variant">RFC</dt><dd class="tabular break-all">${c.rfc || '—'}</dd></div>
        <div><dt class="text-label-sm uppercase text-on-surface-variant">Teléfono</dt><dd class="tabular">${c.telefono || '—'}</dd></div>
        <div><dt class="text-label-sm uppercase text-on-surface-variant">Giro</dt><dd>${c.giro_comercial || '—'}</dd></div>
        <div><dt class="text-label-sm uppercase text-on-surface-variant">Obras</dt><dd>${enlaceObras(c)}</dd></div>
      </dl>
      <div class="flex justify-end gap-space-xs">${botones(c)}</div>
    </li>`)}</ul>`);
}

/* =====================================================================
 * 2. FORMULARIO DE ALTA Y EDICIÓN
 * ===================================================================== */
let focoPrevio = null;
const CAMPOS = ['cli-nombre', 'cli-rfc', 'cli-telefono'];

function abrirModal(cliente = null) {
  focoPrevio = document.activeElement;
  $('form-cliente').reset();
  limpiarErrores();
  estado.editando = cliente ? cliente.id_cliente : null;
  $('modal-etiqueta').textContent = cliente ? 'Editar cliente' : 'Nuevo cliente';
  $('modal-titulo').textContent = cliente ? cliente.nombre : 'Registrar cliente';
  if (cliente) {
    $('cli-nombre').value = cliente.nombre || '';
    $('cli-rfc').value = cliente.rfc || '';
    $('cli-telefono').value = cliente.telefono || '';
    $('cli-giro').value = cliente.giro_comercial || '';
  }
  $('modal-cliente').classList.replace('hidden', 'flex');
  $('cli-nombre').focus();
}

function cerrarModal() {
  $('modal-cliente').classList.replace('flex', 'hidden');
  focoPrevio?.focus();
}

// Muestra (o borra) el mensaje de error debajo de un campo
function marcar(id, mensaje) {
  const p = document.querySelector(`.error-campo[data-para="${id}"]`);
  if (p) { p.textContent = mensaje || ''; p.classList.toggle('hidden', !mensaje); }
  $(id).setAttribute('aria-invalid', mensaje ? 'true' : 'false');
  $(id).classList.toggle('border-peligro', Boolean(mensaje));
}

function limpiarErrores() {
  CAMPOS.forEach((id) => marcar(id, ''));
  $('cli-resultado').classList.add('hidden');
}

// Revisa el formulario (las mismas reglas que el servidor) y lo envía
async function guardar(e) {
  e.preventDefault();
  limpiarErrores();
  const datos = {
    nombre: $('cli-nombre').value.trim(),
    rfc: $('cli-rfc').value.trim().toUpperCase() || null,
    telefono: $('cli-telefono').value.trim() || null,
    giro_comercial: $('cli-giro').value.trim() || null,
  };
  const errores = {
    'cli-nombre': !datos.nombre ? 'Escribe el nombre o razón social.' : '',
    'cli-rfc': datos.rfc && !/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(datos.rfc) ? 'RFC inválido: 3 o 4 letras, 6 números y 3 caracteres (ej. ABC123456XY1).' : '',
    'cli-telefono': datos.telefono && !/^[0-9 +()-]+$/.test(datos.telefono) ? 'Usa solo números, espacios y + ( ) -.' : '',
  };
  Object.entries(errores).forEach(([id, m]) => marcar(id, m));
  const primero = Object.keys(errores).find((id) => errores[id]);
  if (primero) { $(primero).focus(); return; }

  // Desactiva el botón mientras se guarda para evitar registros dobles
  $('btn-guardar').disabled = true;
  const r = estado.editando ? await api.actualizarCliente(estado.editando, datos) : await api.crearCliente(datos);
  $('btn-guardar').disabled = false;

  if (!r.ok) {
    pintar($('cli-resultado'), html`<div class="flex items-start gap-space-sm p-space-md rounded border bg-peligro-tinte text-peligro-texto border-peligro-borde text-body-md">
      <span class="material-symbols-outlined text-[20px]">error</span><p class="flex-1">${r.error}</p></div>`);
    $('cli-resultado').classList.remove('hidden');
    return;
  }
  mostrarAviso(estado.editando ? 'Cliente actualizado.' : 'Cliente registrado.', 'ok');
  cerrarModal();
  await cargar();
}

/* =====================================================================
 * 3. ELIMINAR
 * ===================================================================== */
async function eliminar(id) {
  const c = estado.clientes.find((x) => String(x.id_cliente) === String(id));
  if (!c) return;
  const ok = await confirmar({
    titulo: '¿Eliminar este cliente?',
    mensaje: `Se borrará "${c.nombre}". Esta acción no se puede deshacer. Si el cliente tiene obras registradas no se podrá eliminar.`,
  });
  if (!ok) return;
  const r = await api.eliminarCliente(c.id_cliente);
  if (!r.ok) { mostrarAviso(r.error, 'peligro'); return; }
  mostrarAviso('Cliente eliminado.', 'ok');
  await cargar();
}

/* =====================================================================
 * 4. ARRANQUE
 * ===================================================================== */
function iniciar() {
  if (!sesion) return;
  alReintentar($('listado'), cargar);

  $('f-buscar').addEventListener('input', (e) => { estado.buscar = e.target.value.trim().toLowerCase(); pintarListado(); });
  $('listado').addEventListener('click', (e) => {
    const b = e.target.closest('[data-editar], [data-eliminar]');
    if (!b) return;
    if (b.dataset.editar) abrirModal(estado.clientes.find((c) => String(c.id_cliente) === b.dataset.editar));
    else eliminar(b.dataset.eliminar);
  });

  $('btn-nuevo').addEventListener('click', () => abrirModal());
  $('form-cliente').addEventListener('submit', guardar);
  $('cli-rfc').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase(); });
  document.querySelectorAll('[data-cerrar-modal]').forEach((b) => b.addEventListener('click', cerrarModal));
  $('modal-cliente').addEventListener('click', (e) => { if (e.target === $('modal-cliente')) cerrarModal(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('modal-cliente').classList.contains('hidden')) cerrarModal();
  });

  cargar();
}

iniciar();
