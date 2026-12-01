/*
 * Herramientas compartidas que usan todas las pantallas de la aplicación.
 * Regla de seguridad: todo dato que escriba el usuario o venga de la base de datos
 * se limpia antes de mostrarse para evitar que altere o dañe la página.
 */

/* =====================================================================
 * 1. LIMPIEZA DE TEXTOS Y ARMADO SEGURO DE PANTALLAS
 * ===================================================================== */

// Limpia cualquier símbolo extraño en los textos para evitar que alguien inyecte código malicioso en la página
export function escapeHTML(valor) {
  if (valor === null || valor === undefined) return '';
  return String(valor)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Marca un pedazo de diseño como confiable porque lo creó el propio sistema y no un usuario externo
class HtmlSeguro {
  constructor(texto) { this.texto = texto; }
  toString() { return this.texto; }
}
export const seguro = (texto) => new HtmlSeguro(texto);

// Arma pedazos de pantalla mezclando diseño con datos, limpiando automáticamente cualquier información externa
export function html(partes, ...valores) {
  const convertir = (v) => {
    if (v instanceof HtmlSeguro) return v.texto;
    if (Array.isArray(v)) return v.map(convertir).join('');
    return escapeHTML(v);
  };
  let salida = partes[0];
  valores.forEach((v, i) => { salida += convertir(v) + partes[i + 1]; });
  return seguro(salida);
}

/* =====================================================================
 * 2. MANEJO DE FECHAS, HORAS Y RELOJ
 * ===================================================================== */

// Listas de nombres cortos y largos de días y meses en español
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS_LARGOS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// Agrega un cero a la izquierda si el número tiene un solo dígito (ejemplo: 9 pasa a ser "09")
const dos = (n) => String(n).padStart(2, '0');

// Convierte cualquier fecha que venga de la base de datos a la hora local sin que se cambie el día por error
export function aFecha(valor) {
  if (!valor) return null;
  if (valor instanceof Date) return isNaN(valor) ? null : valor;
  const soloFecha = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (soloFecha) return new Date(+soloFecha[1], +soloFecha[2] - 1, +soloFecha[3]);
  const d = new Date(valor);
  return isNaN(d) ? null : d;
}

// Ordena una fecha en formato "Año-Mes-Día" para poder comparar fácilmente si dos fechas son el mismo día
export function claveDia(valor = new Date()) {
  const d = aFecha(valor);
  if (!d) return '';
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

// Responde "sí" o "no" para saber si una fecha corresponde exactamente al día de hoy
export const esHoy = (valor) => claveDia(valor) === claveDia(new Date());

// Escribe la fecha en formato corto y fácil de leer (ejemplo: "mié 24 oct 2026")
export function formatoFechaCorta(valor) {
  const d = aFecha(valor);
  if (!d) return '—';
  return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}`;
}

// Escribe la fecha completa y formal para títulos (ejemplo: "miércoles, 24 de octubre de 2026")
export function formatoFechaLarga(valor = new Date()) {
  const d = aFecha(valor);
  if (!d) return '—';
  return `${DIAS_LARGOS[d.getDay()]}, ${d.getDate()} de ${MESES_LARGOS[d.getMonth()]} de ${d.getFullYear()}`;
}

// Quita los segundos de una hora para mostrarla más limpia (ejemplo: "07:42:00" pasa a "07:42")
export function formatoHora(valor) {
  if (!valor) return '--:--';
  const m = /^(\d{1,2}):(\d{2})/.exec(String(valor));
  return m ? `${dos(m[1])}:${m[2]}` : String(valor);
}

// Calcula cuántas horas pasaron entre la hora de entrada y la hora de salida
export function horasEntre(entrada, salida) {
  const min = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; };
  const a = min(entrada), b = min(salida);
  if (a === null || b === null || b < a) return null;
  return Math.round(((b - a) / 60) * 10) / 10;
}

// Obtiene la hora actual exacta en formato horas:minutos:segundos
export const horaActual = (d = new Date()) => `${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;

// Mantiene un reloj funcionando en vivo en la pantalla, actualizándose cada segundo
export function iniciarReloj(elemento, formato = horaActual) {
  if (!elemento) return () => {};
  const pintar = () => { elemento.textContent = formato(new Date()); };
  pintar();
  const id = setInterval(pintar, 1000);
  return () => clearInterval(id); // Permite detener el reloj si se deja de usar
}

/* =====================================================================
 * 3. ELEMENTOS VISUALES REUTILIZABLES (Círculos con iniciales y etiquetas)
 * ===================================================================== */

// Saca las primeras dos letras del nombre de una persona (ejemplo: "Carlos Mendoza Ruiz" -> "CM")
export function iniciales(nombre) {
  const partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  const letras = partes.length === 1 ? partes[0].slice(0, 2) : partes[0][0] + partes[1][0];
  return letras.toUpperCase();
}

// Dibuja un círculo de color con las iniciales del trabajador adentro
export function avatar(nombre, tamano = 'w-9 h-9 text-label-md') {
  return html`<span class="${tamano} inline-flex items-center justify-center rounded-full bg-primary-container text-on-primary font-semibold shrink-0" aria-hidden="true">${iniciales(nombre)}</span>`;
}

// Colores disponibles para las etiquetas de estado (azul, amarillo, verde, gris, rojo)
const TONOS = {
  info: 'bg-info-tinte text-info-texto border-info-borde',
  proceso: 'bg-aviso-tinte text-aviso-texto border-aviso-borde',
  ok: 'bg-ok-tinte text-ok-texto border-ok-borde',
  archivo: 'bg-archivo-tinte text-archivo-texto border-archivo-borde',
  peligro: 'bg-peligro-tinte text-peligro-texto border-peligro-borde',
  neutro: 'bg-surface-container text-on-surface-variant border-outline-variant/60',
};

// Dibuja una pequeña etiqueta redondeada de color para resaltar el estado de algo
export function badge(texto, tono = 'neutro', { punto = false } = {}) {
  const clases = TONOS[tono] || TONOS.neutro;
  const marca = punto ? seguro('<span class="w-1.5 h-1.5 rounded-full bg-current"></span>') : '';
  return html`<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-label-sm whitespace-nowrap ${clases}">${marca}${texto}</span>`;
}

// Elige automáticamente el color de la etiqueta según el estado de la obra (verde si terminó, amarillo si está activa, etc.)
export function badgeEstadoObra(estado) {
  const e = String(estado || '').toLowerCase();
  if (e.includes('termin') || e.includes('cerrad')) return badge(estado, 'ok');
  if (e.includes('proceso') || e.includes('ejecuci') || e.includes('activa')) return badge(estado, 'proceso', { punto: true });
  if (e.includes('cotiz') || e.includes('planea')) return badge(estado, 'info');
  if (e.includes('archiv') || e.includes('cancel')) return badge(estado, 'archivo');
  return badge(estado || 'Sin estado', 'neutro');
}

// Muestra una etiqueta avisando que esa parte de la pantalla usa datos de prueba mientras se termina de conectar
export function chipDemo() {
  return seguro('<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-dashed border-outline text-label-sm text-on-surface-variant bg-surface-container-lowest whitespace-nowrap" title="Esta sección aún no tiene conexión real; muestra datos de prueba"><span class="material-symbols-outlined text-[14px]">science</span>Datos de ejemplo</span>');
}

/* =====================================================================
 * 4. MENSAJES DE CARGA, ERRORES Y AVISOS EMERGENTES
 * ===================================================================== */

// Dibuja un cuadro centrado con un dibujo y un mensaje (sirve para avisar que está cargando, vacío o con error)
function bloqueEstado(icono, titulo, detalle, tono) {
  const color = tono === 'error' ? 'text-peligro-texto' : 'text-on-surface-variant';
  const spin = icono === 'progress_activity' ? ' animate-spin' : '';
  return html`<div class="flex flex-col items-center justify-center text-center gap-space-xs py-space-2xl px-space-lg ${color}" role="${tono === 'error' ? 'alert' : 'status'}">
    <span class="material-symbols-outlined text-[32px]${spin}">${icono}</span>
    <p class="text-title-md">${titulo}</p>
    ${detalle ? html`<p class="text-body-sm text-on-surface-variant max-w-sm">${detalle}</p>` : ''}
  </div>`;
}

// Muestra un círculo girando mientras se esperan los datos
export const estadoCarga = (texto = 'Cargando…') => bloqueEstado('progress_activity', texto, '', 'carga');

// Muestra un mensaje cuando la lista o tabla no tiene ningún dato guardado todavía
export const estadoVacio = (texto = 'Sin registros', detalle = '') => bloqueEstado('inbox', texto, detalle, 'vacio');

// Muestra un aviso de error junto con un botón para volver a intentar cargar la información
export function estadoError(detalle = 'Intenta de nuevo más tarde.', { reintentar = true } = {}) {
  const boton = reintentar
    ? html`<div class="flex justify-center -mt-space-lg pb-space-xl"><button type="button" data-accion="reintentar" class="inline-flex items-center gap-1 h-10 px-space-md rounded border border-slate-300 bg-white text-label-md text-primary-container hover:bg-slate-50 hover:border-slate-400"><span class="material-symbols-outlined text-[18px]">refresh</span>Reintentar</button></div>`
    : '';
  return html`${bloqueEstado('error', 'No se pudieron cargar los datos', detalle, 'error')}${boton}`;
}

// Detecta cuando el usuario hace clic en el botón "Reintentar" y vuelve a pedir los datos
export function alReintentar(contenedor, funcion) {
  contenedor?.addEventListener('click', (e) => {
    if (e.target.closest('[data-accion="reintentar"]')) funcion();
  });
}

// Coloca un mensaje de carga, vacío o error ocupando todo el ancho de una tabla
export function filaEstado(columnas, contenido) {
  return html`<tr><td colspan="${columnas}">${contenido}</td></tr>`;
}

// Coloca el contenido visual preparado dentro de un espacio específico de la pantalla
export function pintar(elemento, contenido) {
  if (elemento) elemento.innerHTML = String(contenido);
}

// Muestra una tarjeta pequeña con un aviso en la esquina inferior derecha que desaparece sola a los 5 segundos
export function mostrarAviso(mensaje, tono = 'info') {
  let caja = document.getElementById('sie-avisos');
  if (!caja) {
    caja = document.createElement('div');
    caja.id = 'sie-avisos';
    caja.className = 'fixed z-[60] bottom-4 right-4 left-4 sm:left-auto sm:w-96 flex flex-col gap-2';
    caja.setAttribute('aria-live', 'polite');
    document.body.appendChild(caja);
  }
  const iconos = { info: 'info', ok: 'check_circle', peligro: 'error', proceso: 'schedule' };
  const aviso = document.createElement('div');
  aviso.className = `flex items-start gap-2 p-space-md rounded border shadow-elev-3 text-body-md ${TONOS[tono] || TONOS.info}`;
  const icono = document.createElement('span');
  icono.className = 'material-symbols-outlined text-[20px]';
  icono.textContent = iconos[tono] || 'info';
  const texto = document.createElement('p');
  texto.className = 'flex-1';
  texto.textContent = mensaje; // Inserta el mensaje como texto simple para mayor seguridad
  aviso.append(icono, texto);
  caja.appendChild(aviso);
  setTimeout(() => aviso.remove(), 5000); // Borra el aviso después de 5 segundos
}

// Muestra una ventana para confirmar una acción delicada (por ejemplo, eliminar un registro).
// Regresa una promesa que vale true si el usuario confirma y false si cancela, toca el fondo o presiona Escape.
export function confirmar({ titulo = '¿Confirmar acción?', mensaje = '', textoBoton = 'Eliminar', tono = 'peligro' } = {}) {
  return new Promise((resolver) => {
    const focoPrevio = document.activeElement;
    const colorBoton = tono === 'peligro' ? 'bg-peligro hover:brightness-95' : 'bg-primary-container hover:bg-nav';
    const caja = document.createElement('div');
    caja.className = 'fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-space-lg bg-[rgba(15,37,55,0.5)] backdrop-blur-[4px]';
    caja.innerHTML = String(html`<div role="alertdialog" aria-modal="true" aria-labelledby="sie-confirmar-titulo" aria-describedby="sie-confirmar-mensaje"
        class="w-full sm:max-w-md bg-surface-container-lowest rounded-t-xl sm:rounded-lg shadow-elev-4">
      <div class="p-space-lg flex items-start gap-space-md">
        <span class="w-10 h-10 shrink-0 rounded-full inline-flex items-center justify-center ${tono === 'peligro' ? 'bg-peligro-tinte text-peligro-texto' : 'bg-info-tinte text-info-texto'}">
          <span class="material-symbols-outlined">${tono === 'peligro' ? 'delete' : 'help'}</span></span>
        <div class="flex-1 min-w-0">
          <h2 id="sie-confirmar-titulo" class="text-title-lg text-on-surface">${titulo}</h2>
          <p id="sie-confirmar-mensaje" class="mt-1 text-body-md text-on-surface-variant">${mensaje}</p>
        </div>
      </div>
      <div class="p-space-lg pt-0 flex flex-col-reverse sm:flex-row sm:justify-end gap-space-sm">
        <button type="button" data-respuesta="no" class="h-12 md:h-10 px-space-lg rounded border border-slate-300 bg-white hover:bg-slate-50 text-primary-container text-label-md">Cancelar</button>
        <button type="button" data-respuesta="si" class="h-12 md:h-10 px-space-lg rounded ${colorBoton} text-white text-label-md">${textoBoton}</button>
      </div>
    </div>`);

    // Cierra la ventana, regresa el foco a donde estaba y entrega la respuesta
    const cerrar = (respuesta) => {
      document.removeEventListener('keydown', alTeclear, true);
      caja.remove();
      focoPrevio?.focus?.();
      resolver(respuesta);
    };
    const alTeclear = (e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrar(false); } };

    caja.addEventListener('click', (e) => {
      if (e.target === caja) return cerrar(false);
      const b = e.target.closest('[data-respuesta]');
      if (b) cerrar(b.dataset.respuesta === 'si');
    });
    document.addEventListener('keydown', alTeclear, true);
    document.body.appendChild(caja);
    caja.querySelector('[data-respuesta="no"]').focus(); // Por seguridad, el foco empieza en "Cancelar"
  });
}

// Convierte un número normal en formato de dinero mexicano (ejemplo: 485000 -> "$485,000 MXN")
export function formatoMXN(valor) {
  const n = Number(valor);
  if (!isFinite(n)) return '—';
  return `$${n.toLocaleString('es-MX', { maximumFractionDigits: 0 })} MXN`;
}
