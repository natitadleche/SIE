/*
 * Pantalla de "Personal" (personal.html) — exclusiva para jefes y administradores.
 * - Registro de nuevos trabajadores: guarda los datos directamente en la base de datos real.
 *   (La base de datos les asigna automáticamente el puesto de "Personal" de campo).
 * - Lista de trabajadores existentes: viene de GET /api/personal (sin contraseñas).
 */
import { montarLayout } from '../layout.js';
import * as api from '../api.js';
import { html, pintar, avatar, badge, estadoCarga, estadoVacio, estadoError, alReintentar, mostrarAviso } from '../utils.js';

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

// Muestra un recuadro verde (si se guardó bien) o rojo (si hubo error) justo arriba de los botones
function resultado(tono, mensaje) {
  const clases = tono === 'ok' ? 'bg-ok-tinte text-ok-texto border-ok-borde' : 'bg-peligro-tinte text-peligro-texto border-peligro-borde';
  pintar($('alta-resultado'), html`<div class="flex items-start gap-space-sm p-space-md rounded border ${clases} text-body-md">
    <span class="material-symbols-outlined text-[20px]">${tono === 'ok' ? 'check_circle' : 'error'}</span><p class="flex-1">${mensaje}</p></div>`);
  $('alta-resultado').classList.toggle('hidden', !mensaje);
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
 * 3. LISTA GENERAL DE PERSONAL REGISTRADO
 * ===================================================================== */

// Pide la lista de trabajadores existentes y la dibuja en la tarjeta de la derecha con sus iniciales y etiqueta si saben manejar
async function cargarLista() {
  pintar($('lista-personal'), estadoCarga());
  const r = await api.personal();
  if (!r.ok) { pintar($('lista-personal'), estadoError(r.error)); return; }
  if (r.data.length === 0) { pintar($('lista-personal'), estadoVacio('Sin registros', 'Aún no hay personal de campo.')); return; }
  
  pintar($('lista-personal'), html`<ul class="divide-y divide-linea">${r.data.map((p) => html`<li class="px-space-lg py-space-sm flex items-center gap-space-sm">
    ${avatar(p.nombre)}
    <div class="flex-1 min-w-0"><p class="text-title-md text-on-surface truncate">${p.nombre}</p>
      <p class="text-body-sm text-on-surface-variant tabular">${p.telefono}</p></div>
    ${p.sabe_manejar ? badge('Maneja', 'info') : ''}
  </li>`)}</ul>`);
}

/* =====================================================================
 * 4. ENCENDIDO DE LA PANTALLA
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
  
  alReintentar($('lista-personal'), cargarLista);
  cargarLista();
}

iniciar();
