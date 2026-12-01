/*
 * Obras e Instalaciones (obras.html) — solo JefeAdmin / Admin.
 *  - Listado, KPI, filtros y expediente con datos reales de GET /api/obras.
 *  - Alta y edición en el mismo formulario (POST / PUT /api/obras).
 *  - Cerrar obra = cambiar su estado a 'Terminada' (PUT /api/obras/:id).
 *  - Eliminar pide confirmación; si la obra tiene historial el servidor responde 409 y se muestra el motivo.
 * Solo se muestran campos que existen en la tabla OBRAS (más el nombre del
 * cliente y conteos derivados de ASIGNACION_OBRAS / USO_MATERIALES).
 */
import { montarLayout } from '../layout.js';
import * as api from '../api.js';
import {
  html, pintar, badge, badgeEstadoObra, estadoCarga, estadoVacio, estadoError, alReintentar, mostrarAviso,
  aFecha, claveDia, formatoFechaCorta, formatoMXN, confirmar,
} from '../utils.js';

const sesion = montarLayout('obras', 'Obras e Instalaciones');
const $ = (id) => document.getElementById(id);

const ESTADOS = ['Cotizada', 'En Proceso', 'Terminada'];
// Color del borde superior de cada tarjeta según el estado (DESIGN.md).
const BORDE_ESTADO = { 'En Proceso': 'border-t-aviso', Terminada: 'border-t-ok', Cotizada: 'border-t-info' };

// editando: id de la obra que se está modificando en el formulario (null = obra nueva)
// expediente: id de la obra abierta en el panel lateral (para ignorar respuestas de una obra que ya se cerró)
const estado = { obras: [], clientes: [], vista: 'tarjetas', buscar: '', fEstado: '', fCliente: '', editando: null, expediente: null };

// Escribe un número con la palabra en singular o plural (ej. "1 persona asignada", "3 personas asignadas")
const plural = (n, uno, varios) => `${Number(n || 0)} ${Number(n) === 1 ? uno : varios}`;
const codigo = (o) => `OB-${String(o.id_obra).padStart(3, '0')}`;
const esFutura = (fecha) => aFecha(fecha) > aFecha(claveDia());

/* =====================================================================
 * Carga
 * ===================================================================== */
async function cargar() {
  pintar($('kpis'), html`<div class="col-span-full bg-surface-container-lowest border border-linea rounded-lg">${estadoCarga()}</div>`);
  pintar($('listado'), html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoCarga('Cargando obras…')}</div>`);

  const [ro, rc] = await Promise.all([api.obras(), api.clientes()]);
  if (!ro.ok) {
    pintar($('kpis'), '');
    pintar($('listado'), html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoError(ro.error)}</div>`);
    return;
  }
  estado.obras = ro.data;
  estado.clientes = rc.ok ? rc.data : [];
  llenarFiltros();
  pintarKpis();
  pintarListado();
}

function llenarFiltros() {
  const opciones = (sel, lista) => {
    const actual = sel.value;
    sel.querySelectorAll('option:not([value=""])').forEach((o) => o.remove());
    lista.forEach(([valor, texto]) => sel.add(new Option(texto, valor))); // Option usa texto plano
    sel.value = actual;
  };
  opciones($('f-estado'), ESTADOS.map((e) => [e, e]));
  opciones($('f-cliente'), estado.clientes.map((c) => [String(c.id_cliente), c.nombre]));
  opciones($('obra-cliente'), estado.clientes.map((c) => [String(c.id_cliente), c.nombre]));
}

/* =====================================================================
 * KPI
 * ===================================================================== */
function pintarKpis() {
  const por = (e) => estado.obras.filter((o) => o.estado === e);
  const suma = (lista) => lista.reduce((s, o) => s + Number(o.presupuesto || 0), 0);
  const proceso = por('En Proceso'); const cotizadas = por('Cotizada'); const terminadas = por('Terminada');
  const personal = proceso.reduce((s, o) => s + (o.personal_asignado || 0), 0);

  pintar($('conteo-activas'), estado.obras.length
    ? html`<span class="px-2 py-0.5 rounded-full bg-primary-container text-white text-label-md align-middle">${proceso.length} en proceso</span>` : '');

  const kpi = (titulo, icono, valor, nota, colorNota = 'text-on-surface-variant') => html`<article class="bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 p-space-lg flex items-start gap-space-md">
    <div class="flex-1 min-w-0"><h3 class="text-label-sm uppercase text-on-surface-variant">${titulo}</h3>
      <p class="mt-1 text-headline-md text-primary tabular break-words">${valor}</p>
      <p class="text-body-sm ${colorNota}">${nota}</p></div>
    <span class="w-11 h-11 shrink-0 rounded bg-surface-container text-primary-container inline-flex items-center justify-center"><span class="material-symbols-outlined">${icono}</span></span>
  </article>`;

  pintar($('kpis'), html`
    ${kpi('En proceso', 'engineering', `${proceso.length} ${proceso.length === 1 ? 'obra' : 'obras'}`, plural(personal, 'persona asignada', 'personas asignadas'), 'text-secondary')}
    ${kpi('Presupuesto en proceso', 'payments', formatoMXN(suma(proceso)), `de ${formatoMXN(suma(estado.obras))} en total`)}
    ${kpi('Cotizadas', 'request_quote', `${cotizadas.length} ${cotizadas.length === 1 ? 'obra' : 'obras'}`, `${formatoMXN(suma(cotizadas))} por confirmar`, 'text-info-texto')}
    ${kpi('Terminadas', 'task_alt', `${terminadas.length} ${terminadas.length === 1 ? 'obra' : 'obras'}`, `${formatoMXN(suma(terminadas))} ejecutados`, 'text-ok-texto')}
  `);
}

/* =====================================================================
 * Listado (tarjetas / tabla)
 * ===================================================================== */
function filtradas() {
  const q = estado.buscar;
  return estado.obras.filter((o) =>
    (!estado.fEstado || o.estado === estado.fEstado)
    && (!estado.fCliente || String(o.id_cliente) === estado.fCliente)
    && (!q || `${codigo(o)} ${o.nombre} ${o.cliente || ''} ${o.direccion || ''}`.toLowerCase().includes(q)));
}

function tarjeta(o) {
  const futura = esFutura(o.fecha_inicio);
  return html`<article class="bg-surface-container-lowest border border-linea border-t-4 ${BORDE_ESTADO[o.estado] || 'border-t-outline'} rounded-lg shadow-elev-1 hover:shadow-elev-2 transition-shadow p-space-lg flex flex-col gap-space-md">
    <div class="flex items-start justify-between gap-space-sm">
      <p class="text-label-md text-secondary tabular">${codigo(o)}</p>${badgeEstadoObra(o.estado)}
    </div>
    <h3 class="text-title-lg text-on-surface">${o.nombre}</h3>
    <div class="flex flex-col gap-1 text-body-sm">
      <p class="flex items-start gap-1 text-on-surface"><span class="material-symbols-outlined text-[18px] text-apagado">domain</span>${o.cliente || 'Sin cliente'}</p>
      <p class="flex items-start gap-1 text-on-surface-variant"><span class="material-symbols-outlined text-[18px] text-apagado">location_on</span><span class="line-clamp-2">${o.direccion || 'Sin dirección registrada'}</span></p>
    </div>
    <dl class="grid grid-cols-2 gap-space-sm rounded bg-surface-container-low border border-linea p-space-md">
      <div><dt class="text-label-sm uppercase text-on-surface-variant">${o.estado === 'Cotizada' ? 'Presupuesto estimado' : 'Presupuesto'}</dt>
        <dd class="text-title-md text-on-surface tabular">${o.presupuesto != null ? formatoMXN(o.presupuesto) : '—'}</dd></div>
      <div><dt class="text-label-sm uppercase text-on-surface-variant">${futura ? 'Inicio programado' : 'Fecha de inicio'}</dt>
        <dd class="text-title-md text-on-surface">${formatoFechaCorta(o.fecha_inicio)}</dd></div>
    </dl>
    <div class="flex flex-wrap gap-x-space-lg gap-y-1 text-body-sm text-on-surface-variant">
      <span class="inline-flex items-center gap-1"><span class="material-symbols-outlined text-[18px]">groups</span>${plural(o.personal_asignado, 'persona asignada', 'personas asignadas')}</span>
      <span class="inline-flex items-center gap-1"><span class="material-symbols-outlined text-[18px]">inventory_2</span>${plural(o.materiales_registrados, 'registro de material', 'registros de material')}</span>
    </div>
    <div class="mt-auto flex gap-space-xs">
      <button type="button" data-expediente="${o.id_obra}" class="flex-1 h-12 md:h-10 inline-flex items-center justify-center gap-space-xs rounded bg-surface-container-low hover:bg-surface-container border border-linea text-primary-container text-label-md">
        <span class="material-symbols-outlined text-[20px]">folder_open</span>Ver expediente
      </button>
      ${botonesAccion(o)}
    </div>
  </article>`;
}

// Botones pequeños de "Editar" y "Eliminar" que se repiten en tarjetas y tabla
function botonesAccion(o) {
  return html`<button type="button" data-editar="${o.id_obra}" class="w-12 h-12 md:w-10 md:h-10 shrink-0 inline-flex items-center justify-center rounded border border-linea text-primary-container hover:bg-surface-container" aria-label="Editar ${o.nombre}" title="Editar"><span class="material-symbols-outlined">edit</span></button>
    <button type="button" data-eliminar="${o.id_obra}" class="w-12 h-12 md:w-10 md:h-10 shrink-0 inline-flex items-center justify-center rounded border border-linea text-peligro-texto hover:bg-peligro-tinte" aria-label="Eliminar ${o.nombre}" title="Eliminar"><span class="material-symbols-outlined">delete</span></button>`;
}

function tabla(lista) {
  return html`<div class="bg-surface-container-lowest border border-linea rounded-lg shadow-elev-1 overflow-x-auto">
    <table class="tabla-sie w-full min-w-[920px] text-left">
      <thead class="bg-slate-50 border-b-2 border-linea"><tr class="text-label-sm uppercase text-archivo-texto">
        <th scope="col" class="px-space-lg py-space-sm">Código</th>
        <th scope="col" class="px-space-md py-space-sm">Obra</th>
        <th scope="col" class="px-space-md py-space-sm">Cliente</th>
        <th scope="col" class="px-space-md py-space-sm">Estado</th>
        <th scope="col" class="px-space-md py-space-sm text-right">Presupuesto</th>
        <th scope="col" class="px-space-md py-space-sm">Inicio</th>
        <th scope="col" class="px-space-md py-space-sm text-right">Personal</th>
        <th scope="col" class="px-space-md py-space-sm"><span class="sr-only">Acciones</span></th>
      </tr></thead>
      <tbody>${lista.map((o) => html`<tr class="border-b border-linea last:border-0">
        <td class="px-space-lg py-space-sm text-tabular-code text-secondary whitespace-nowrap">${codigo(o)}</td>
        <td class="px-space-md py-space-sm text-title-md">${o.nombre}</td>
        <td class="px-space-md py-space-sm text-body-md">${o.cliente || '—'}</td>
        <td class="px-space-md py-space-sm">${badgeEstadoObra(o.estado)}</td>
        <td class="px-space-md py-space-sm text-tabular-code text-right whitespace-nowrap">${o.presupuesto != null ? formatoMXN(o.presupuesto) : '—'}</td>
        <td class="px-space-md py-space-sm text-body-md whitespace-nowrap">${formatoFechaCorta(o.fecha_inicio)}</td>
        <td class="px-space-md py-space-sm text-tabular-code text-right">${o.personal_asignado || 0}</td>
        <td class="px-space-md py-space-sm"><div class="flex justify-end gap-space-xs"><button type="button" data-expediente="${o.id_obra}" class="w-10 h-10 inline-flex items-center justify-center rounded text-primary-container hover:bg-surface-container" aria-label="Ver expediente de ${o.nombre}" title="Ver expediente"><span class="material-symbols-outlined">folder_open</span></button>${botonesAccion(o)}</div></td>
      </tr>`)}</tbody>
    </table></div>`;
}

function pintarListado() {
  // Botones de vista
  document.querySelectorAll('[data-vista]').forEach((b) => {
    const activa = b.dataset.vista === estado.vista;
    b.setAttribute('aria-pressed', String(activa));
    b.className = `inline-flex items-center gap-1 h-10 md:h-8 px-space-md rounded text-label-md ${activa ? 'bg-surface-container-lowest text-primary shadow-elev-1' : 'text-on-surface-variant hover:text-on-surface'}`;
  });

  const lista = filtradas();
  $('listado-info').textContent = `Mostrando ${lista.length} de ${estado.obras.length} obras`;
  if (estado.obras.length === 0) {
    pintar($('listado'), html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoVacio('Sin obras registradas', 'Registra la primera obra con el botón "Registrar nueva obra".')}</div>`);
    return;
  }
  if (lista.length === 0) {
    pintar($('listado'), html`<div class="bg-surface-container-lowest border border-linea rounded-lg">${estadoVacio('Sin resultados', 'Ninguna obra coincide con los filtros.')}</div>`);
    return;
  }
  pintar($('listado'), estado.vista === 'tabla'
    ? tabla(lista)
    : html`<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-sm md:gap-gutter">${lista.map(tarjeta)}</div>`);
}

/* =====================================================================
 * Expediente (panel lateral)
 * ===================================================================== */
let focoPrevio = null;

function abrirExpediente(id) {
  const o = estado.obras.find((x) => String(x.id_obra) === String(id));
  if (!o) return;
  focoPrevio = document.activeElement;
  $('drawer-codigo').textContent = codigo(o);
  $('drawer-titulo').textContent = o.nombre;
  const fila = (t, v) => html`<div class="py-space-sm flex justify-between gap-space-md border-b border-linea last:border-0">
    <dt class="text-body-sm text-on-surface-variant">${t}</dt><dd class="text-body-md text-on-surface text-right">${v}</dd></div>`;
  // Caja de cada sección del detalle; su contenido lo llena cargarDetalle() con datos reales
  const caja = (id, titulo, icono) => html`<div class="rounded border border-linea p-space-md flex flex-col gap-space-sm">
    <h4 class="text-title-md text-on-surface flex items-center gap-space-xs"><span class="material-symbols-outlined text-[20px] text-secondary">${icono}</span>${titulo}</h4>
    <div id="${id}">${estadoCarga()}</div></div>`;

  pintar($('drawer-cuerpo'), html`
    <div class="flex items-center justify-between gap-space-sm">${badgeEstadoObra(o.estado)}</div>
    <section><h3 class="text-label-sm uppercase text-on-surface-variant mb-space-xs">Datos generales</h3>
      <dl>${fila('Cliente', o.cliente || '—')}${fila('Dirección', o.direccion || '—')}
        ${fila('Presupuesto', o.presupuesto != null ? formatoMXN(o.presupuesto) : '—')}
        ${fila(esFutura(o.fecha_inicio) ? 'Inicio programado' : 'Fecha de inicio', formatoFechaCorta(o.fecha_inicio))}
        ${fila('Personal asignado', plural(o.personal_asignado, 'persona', 'personas'))}
        ${fila('Registros de material', o.materiales_registrados || 0)}</dl>
    </section>
    <section class="flex flex-col sm:flex-row gap-space-sm" aria-label="Acciones de la obra">
      <button type="button" data-editar="${o.id_obra}" class="sm:flex-1 h-12 md:h-10 px-space-md inline-flex items-center justify-center gap-space-xs rounded border border-slate-300 bg-white hover:bg-slate-50 text-primary-container text-label-md">
        <span class="material-symbols-outlined text-[20px]">edit</span>Editar</button>
      ${o.estado !== 'Terminada' ? html`<button type="button" data-cerrar-obra="${o.id_obra}" class="sm:flex-1 h-12 md:h-10 px-space-md inline-flex items-center justify-center gap-space-xs rounded bg-primary-container hover:bg-nav text-white text-label-md">
        <span class="material-symbols-outlined text-[20px]">task_alt</span>Cerrar obra</button>` : ''}
      <button type="button" data-eliminar="${o.id_obra}" class="h-12 md:h-10 px-space-md inline-flex items-center justify-center gap-space-xs rounded border border-peligro-borde text-peligro-texto hover:bg-peligro-tinte text-label-md">
        <span class="material-symbols-outlined text-[20px]">delete</span>Eliminar</button>
    </section>
    <section class="flex flex-col gap-space-sm"><h3 class="text-label-sm uppercase text-on-surface-variant">Detalle</h3>
      ${caja('exp-cuadrilla', 'Cuadrilla asignada', 'groups')}
      ${caja('exp-materiales', 'Materiales utilizados', 'inventory_2')}
      ${caja('exp-prestamos', 'Herramientas prestadas', 'construction')}
      <div class="rounded border border-dashed border-outline-variant p-space-md flex gap-space-sm text-body-sm text-on-surface-variant">
        <span class="material-symbols-outlined text-[20px]">photo_camera</span>
        <div class="flex-1"><p class="text-title-md text-on-surface flex flex-wrap items-center gap-space-xs">Bitácoras y evidencias ${badge('Próximamente', 'neutro')}</p>
          <p>Esta función aún no está disponible.</p></div></div>
    </section>`);
  estado.expediente = o.id_obra;
  cargarDetalle(o.id_obra);

  $('drawer').classList.replace('hidden', 'flex');
  $('drawer-fondo').classList.remove('hidden');
  $('drawer').querySelector('[data-cerrar-drawer]').focus();
}

// Pide al mismo tiempo la cuadrilla, los materiales usados y los préstamos de la obra, y llena cada caja del detalle
async function cargarDetalle(idObra) {
  const [rc, rm, rp] = await Promise.all([api.cuadrillaObra(idObra), api.usosMaterial(idObra), api.prestamos(idObra)]);
  if (estado.expediente !== idObra) return; // El usuario ya cerró o cambió de obra mientras se cargaba
  const MAX = 8; // Cuántos renglones se muestran por sección; el resto se resume con un enlace
  const vacio = (texto) => html`<p class="text-body-sm text-on-surface-variant">${texto}</p>`;
  const resto = (lista, href, texto) => (lista.length > MAX
    ? html`<a href="${href}" class="text-body-sm text-primary-container underline underline-offset-2">y ${lista.length - MAX} ${texto} más</a>` : '');
  const renglon = (izq, der) => html`<li class="py-space-xs flex items-start justify-between gap-space-sm"><div class="min-w-0">${izq}</div><div class="shrink-0 text-right">${der}</div></li>`;

  // Cuadrilla: quién ha sido asignado a la obra, cuántos días y si le toca hoy
  pintar($('exp-cuadrilla'), !rc.ok ? estadoError(rc.error, { reintentar: false })
    : rc.data.length === 0 ? vacio('Nadie ha sido asignado a esta obra.')
      : html`<ul class="divide-y divide-linea">${rc.data.slice(0, MAX).map((p) => renglon(
        html`<p class="text-body-md text-on-surface">${p.nombre}</p><p class="text-body-sm text-on-surface-variant">${p.dias_asignado} ${Number(p.dias_asignado) === 1 ? 'día' : 'días'} · última vez ${formatoFechaCorta(p.ultima_fecha)}</p>`,
        Number(p.asignado_hoy) ? badge('Hoy', 'proceso', { punto: true }) : ''))}</ul>${resto(rc.data, 'personal.html', 'personas')}`);

  // Materiales: cada registro de uso con su cantidad, unidad y fecha
  pintar($('exp-materiales'), !rm.ok ? estadoError(rm.error, { reintentar: false })
    : rm.data.length === 0 ? vacio('Sin materiales registrados en esta obra.')
      : html`<ul class="divide-y divide-linea">${rm.data.slice(0, MAX).map((u) => renglon(
        html`<p class="text-body-md text-on-surface">${u.material}</p><p class="text-body-sm text-on-surface-variant">${formatoFechaCorta(u.fecha)}</p>`,
        html`<span class="text-body-md tabular">${Number(u.cantidad).toLocaleString('es-MX', { maximumFractionDigits: 2 })}</span> <span class="text-body-sm text-on-surface-variant">${u.unidad || ''}</span>`))}</ul>${resto(rm.data, 'materiales.html', 'registros')}`);

  // Préstamos: herramientas prestadas para esta obra (abiertas primero)
  pintar($('exp-prestamos'), !rp.ok ? estadoError(rp.error, { reintentar: false })
    : rp.data.length === 0 ? vacio('No se han prestado herramientas para esta obra.')
      : html`<ul class="divide-y divide-linea">${rp.data.slice(0, MAX).map((p) => renglon(
        html`<p class="text-body-md text-on-surface">${p.herramienta}</p><p class="text-body-sm text-on-surface-variant">${p.trabajador || '—'} · ${formatoFechaCorta(p.fecha_prestamo)}</p>`,
        p.fecha_devolucion ? badge('Devuelta', 'ok') : badge('Abierto', 'info', { punto: true })))}</ul>${resto(rp.data, 'herramientas.html', 'préstamos')}`);
}

function cerrarExpediente() {
  estado.expediente = null;
  $('drawer').classList.replace('flex', 'hidden');
  $('drawer-fondo').classList.add('hidden');
  focoPrevio?.focus();
}

/* =====================================================================
 * Modal: alta y edición de obra
 * ===================================================================== */

// Abre el formulario vacío (obra nueva) o con los datos de una obra existente (edición)
function abrirModal(obra = null) {
  focoPrevio = document.activeElement;
  $('form-obra').reset();
  limpiarErrores();
  estado.editando = obra ? obra.id_obra : null;
  $('modal-etiqueta').textContent = obra ? codigo(obra) : 'Nueva obra';
  $('modal-titulo').textContent = obra ? 'Editar obra' : 'Alta de nueva obra';
  if (obra) {
    $('obra-nombre').value = obra.nombre || '';
    $('obra-cliente').value = obra.id_cliente != null ? String(obra.id_cliente) : '';
    $('obra-presupuesto').value = obra.presupuesto ?? '';
    $('obra-fecha').value = obra.fecha_inicio || ''; // Ya llega como "AAAA-MM-DD", el formato que pide el campo de fecha
    $('obra-estado').value = obra.estado || 'Cotizada';
    $('obra-direccion').value = obra.direccion || '';
  }
  $('modal-obra').classList.replace('hidden', 'flex');
  $('obra-nombre').focus();
}

// Convierte una obra del listado en los datos que espera el servidor al guardar
const datosDeObra = (o) => ({
  nombre: o.nombre, direccion: o.direccion, presupuesto: o.presupuesto,
  fecha_inicio: o.fecha_inicio, estado: o.estado, id_cliente: o.id_cliente,
});

// Cierra una obra cambiando su estado a 'Terminada'
async function cerrarObra(id) {
  const o = estado.obras.find((x) => String(x.id_obra) === String(id));
  if (!o) return;
  const ok = await confirmar({
    titulo: '¿Cerrar esta obra?', textoBoton: 'Cerrar obra', tono: 'info',
    mensaje: `"${o.nombre}" pasará a estado Terminada. Podrás cambiarlo después desde Editar.`,
  });
  if (!ok) return;
  const r = await api.actualizarObra(o.id_obra, { ...datosDeObra(o), estado: 'Terminada' });
  if (!r.ok) { mostrarAviso(r.error, 'peligro'); return; }
  mostrarAviso('Obra cerrada.', 'ok');
  cerrarExpediente();
  await cargar();
}

// Pide confirmación y borra la obra. Si tiene historial, el servidor lo impide (409) y se muestra el motivo.
async function eliminarObra(id) {
  const o = estado.obras.find((x) => String(x.id_obra) === String(id));
  if (!o) return;
  const ok = await confirmar({
    titulo: '¿Eliminar esta obra?',
    mensaje: `Se borrará "${o.nombre}". Esta acción no se puede deshacer. Si la obra ya tiene personal, préstamos o materiales registrados no se podrá eliminar.`,
  });
  if (!ok) return;
  const r = await api.eliminarObra(o.id_obra);
  if (!r.ok) { mostrarAviso(r.error, 'peligro'); return; }
  mostrarAviso('Obra eliminada.', 'ok');
  cerrarExpediente();
  await cargar();
}

function cerrarModal() {
  $('modal-obra').classList.replace('flex', 'hidden');
  focoPrevio?.focus();
}

function marcar(id, mensaje) {
  const p = document.querySelector(`.error-campo[data-para="${id}"]`);
  if (p) { p.textContent = mensaje || ''; p.classList.toggle('hidden', !mensaje); }
  $(id).setAttribute('aria-invalid', mensaje ? 'true' : 'false');
  $(id).classList.toggle('border-peligro', Boolean(mensaje));
}

function limpiarErrores() {
  ['obra-nombre', 'obra-cliente', 'obra-presupuesto'].forEach((id) => marcar(id, ''));
  $('obra-resultado').classList.add('hidden');
}

async function guardarObra(e) {
  e.preventDefault();
  limpiarErrores();
  const nombre = $('obra-nombre').value.trim();
  const idCliente = $('obra-cliente').value;
  const presTexto = $('obra-presupuesto').value;
  const presupuesto = presTexto === '' ? null : Number(presTexto);

  const errores = {
    'obra-nombre': !nombre ? 'Escribe el nombre de la obra.' : nombre.length < 5 ? 'El nombre debe tener al menos 5 caracteres.' : '',
    'obra-cliente': !idCliente ? 'Selecciona un cliente.' : '',
    // DECIMAL(10,2) admite hasta 99,999,999.99
    'obra-presupuesto': presupuesto !== null && (!isFinite(presupuesto) || presupuesto < 0 || presupuesto > 99999999.99)
      ? 'Escribe un monto entre 0 y 99,999,999.99.' : '',
  };
  Object.entries(errores).forEach(([id, m]) => marcar(id, m));
  const primero = Object.keys(errores).find((id) => errores[id]);
  if (primero) { $(primero).focus(); return; }

  const datos = {
    nombre,
    direccion: $('obra-direccion').value.trim() || null,
    presupuesto,
    fecha_inicio: $('obra-fecha').value || null,
    estado: $('obra-estado').value,
    id_cliente: Number(idCliente),
  };
  // Desactiva el botón mientras se guarda para evitar registros dobles
  const boton = $('btn-guardar-obra');
  boton.disabled = true;
  const r = estado.editando ? await api.actualizarObra(estado.editando, datos) : await api.crearObra(datos);
  boton.disabled = false;

  // Si el servidor rechaza los datos, muestra su mensaje dentro del formulario sin cerrarlo
  if (!r.ok) {
    pintar($('obra-resultado'), html`<div class="flex items-start gap-space-sm p-space-md rounded border bg-peligro-tinte text-peligro-texto border-peligro-borde text-body-md">
      <span class="material-symbols-outlined text-[20px]">error</span><p class="flex-1">${r.error}</p></div>`);
    $('obra-resultado').classList.remove('hidden');
    $('obra-resultado').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return;
  }
  mostrarAviso(estado.editando ? 'Obra actualizada.' : 'Obra registrada.', 'ok');
  cerrarModal();
  cerrarExpediente();
  await cargar();
}

/* =====================================================================
 * Arranque
 * ===================================================================== */
function iniciar() {
  if (!sesion) return;
  alReintentar($('listado'), cargar);

  $('f-buscar').addEventListener('input', (e) => { estado.buscar = e.target.value.trim().toLowerCase(); pintarListado(); });
  $('f-estado').addEventListener('change', (e) => { estado.fEstado = e.target.value; pintarListado(); });
  $('f-cliente').addEventListener('change', (e) => { estado.fCliente = e.target.value; pintarListado(); });
  document.querySelectorAll('[data-vista]').forEach((b) => b.addEventListener('click', () => { estado.vista = b.dataset.vista; pintarListado(); }));
  // Un solo "escucha" para los botones del listado y del expediente: ver, editar, cerrar y eliminar
  const alClicAccion = (e) => {
    const b = e.target.closest('[data-expediente], [data-editar], [data-eliminar], [data-cerrar-obra]');
    if (!b) return;
    if (b.dataset.expediente) abrirExpediente(b.dataset.expediente);
    else if (b.dataset.editar) {
      const o = estado.obras.find((x) => String(x.id_obra) === b.dataset.editar);
      if (o) { cerrarExpediente(); abrirModal(o); }
    } else if (b.dataset.eliminar) eliminarObra(b.dataset.eliminar);
    else if (b.dataset.cerrarObra) cerrarObra(b.dataset.cerrarObra);
  };
  $('listado').addEventListener('click', alClicAccion);
  $('drawer-cuerpo').addEventListener('click', alClicAccion);

  $('btn-nueva').addEventListener('click', () => abrirModal());
  $('form-obra').addEventListener('submit', guardarObra);
  document.querySelectorAll('[data-cerrar-modal]').forEach((b) => b.addEventListener('click', cerrarModal));
  $('modal-obra').addEventListener('click', (e) => { if (e.target === $('modal-obra')) cerrarModal(); });
  document.querySelectorAll('[data-cerrar-drawer]').forEach((b) => b.addEventListener('click', cerrarExpediente));
  $('drawer-fondo').addEventListener('click', cerrarExpediente);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('modal-obra').classList.contains('hidden')) cerrarModal();
    else if (!$('drawer').classList.contains('hidden')) cerrarExpediente();
  });

  cargar().then(() => {
    // dashboard.html enlaza con obras.html?nueva=1 para abrir el formulario.
    if (new URLSearchParams(location.search).get('nueva') === '1') abrirModal();
    // clientes.html enlaza con obras.html?cliente=ID para ver solo las obras de ese cliente
    const idCliente = new URLSearchParams(location.search).get('cliente');
    if (idCliente && estado.clientes.some((c) => String(c.id_cliente) === idCliente)) {
      $('f-cliente').value = idCliente; estado.fCliente = idCliente; pintarListado();
    }
  });
}

iniciar();
