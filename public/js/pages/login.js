/*
 * Pantalla de inicio de sesión (index.html).
 * Se encarga de validar el teléfono y la contraseña, pedir acceso al servidor 
 * y dejar pasar al usuario al sistema si sus datos son correctos.
 */

// Carga las herramientas necesarias: la función para iniciar sesión, el manejo de la sesión y el dibujado seguro en pantalla
import { login } from '../api.js';
import { guardarSesion, obtenerSesion, ETIQUETAS_ROL } from '../session.js';
import { html, pintar } from '../utils.js';

// Conecta este código con las cajas de texto, el formulario y los botones de la pantalla
const form = document.getElementById('form-login');
const inputTel = document.getElementById('login-telefono');
const inputPass = document.getElementById('login-password');
const cajaError = document.getElementById('error-login');
const boton = document.getElementById('btn-entrar');

/* ---------- 1. AVISOS AL ENTRAR Y REVISIÓN DE SESIÓN ACTIVA ---------- */
// Revisa si la página se abrió con algún aviso especial (por ejemplo, porque el usuario cerró sesión o no tenía permiso)
const motivo = new URLSearchParams(location.search).get('motivo');
const sesionActual = obtenerSesion();

// Muestra un recuadro de aviso (verde si todo salió bien, amarillo si es una advertencia) arriba del formulario
function aviso(tono, icono, contenido) {
  const clases = tono === 'aviso'
    ? 'bg-aviso-tinte text-aviso-texto border-aviso-borde'
    : 'bg-ok-tinte text-ok-texto border-ok-borde';
  const caja = document.getElementById('aviso-motivo');
  pintar(caja, html`<div class="flex items-start gap-space-sm p-space-md rounded border ${clases} text-body-md" role="status">
    <span class="material-symbols-outlined text-[20px]">${icono}</span><div class="flex-1">${contenido}</div></div>`);
  caja.classList.remove('hidden');
}

// Decide qué hacer en cuanto carga la pantalla según cómo llegó el usuario:
if (motivo === 'permiso' && sesionActual) {
  // 1. Si intentó entrar a una pantalla de jefe sin tener permiso, le avisa y le da un enlace para volver a su panel
  aviso('aviso', 'block', html`Tu perfil (<strong>${ETIQUETAS_ROL[sesionActual.rol] || sesionActual.rol}</strong>) no tiene acceso a esa sección.
    <a href="panel.html" class="block mt-1 font-semibold underline">Volver al Panel General</a>`);
} else if (motivo === 'salida') {
  // 2. Si acaba de darle clic a "Cerrar sesión", le confirma que salió correctamente
  aviso('ok', 'check_circle', html`Sesión cerrada correctamente.`);
} else if (sesionActual) {
  // 3. Si ya tenía su sesión iniciada de antes, lo mete directo al sistema sin pedirle contraseña otra vez
  location.replace('panel.html');
}

/* ---------- 2. BOTÓN DEL OJO PARA VER U OCULTAR LA CONTRASEÑA ---------- */
const btnVer = document.getElementById('ver-password');
btnVer.addEventListener('click', () => {
  const visible = inputPass.type === 'text';
  // Cambia entre mostrar las letras normales o esconderlas con puntitos
  inputPass.type = visible ? 'password' : 'text';
  // Cambia el dibujo del ojito (abierto o tachado)
  btnVer.setAttribute('aria-pressed', String(!visible));
  btnVer.setAttribute('aria-label', visible ? 'Mostrar contraseña' : 'Ocultar contraseña');
  btnVer.querySelector('span').textContent = visible ? 'visibility' : 'visibility_off';
});

/* ---------- 3. REVISIÓN DE LOS DATOS ANTES DE ENVIARLOS ---------- */
// Pinta el borde rojo en la caja de texto y muestra un mensaje abajo si el usuario escribió algo mal
function marcarCampo(input, idError, mensaje) {
  const p = document.getElementById(idError);
  p.textContent = mensaje || '';
  p.classList.toggle('hidden', !mensaje);
  input.setAttribute('aria-invalid', mensaje ? 'true' : 'false');
  input.classList.toggle('border-peligro', Boolean(mensaje));
}

// Revisa que el teléfono tenga solo números (entre 7 y 20 dígitos) y que la contraseña no esté vacía
function validar() {
  const tel = inputTel.value.trim();
  const pass = inputPass.value;
  let ok = true;
  
  if (!tel) { 
    marcarCampo(inputTel, 'error-telefono', 'Escribe tu teléfono.'); 
    ok = false; 
  } else if (!/^\d{7,20}$/.test(tel)) {
    marcarCampo(inputTel, 'error-telefono', 'El teléfono solo debe contener números.'); 
    ok = false; 
  } else {
    marcarCampo(inputTel, 'error-telefono', '');
  }

  if (!pass) { 
    marcarCampo(inputPass, 'error-password', 'Escribe tu contraseña.'); 
    ok = false; 
  } else {
    marcarCampo(inputPass, 'error-password', '');
  }
  return ok;
}

// Muestra un cuadro rojo con el mensaje de error si el servidor rechazó la entrada o no hay internet
function mostrarError(mensaje) {
  pintar(cajaError, html`<div class="flex items-start gap-space-sm p-space-md rounded border bg-peligro-tinte text-peligro-texto border-peligro-borde text-body-md">
    <span class="material-symbols-outlined text-[20px]">error</span><p class="flex-1">${mensaje}</p></div>`);
  cajaError.classList.toggle('hidden', !mensaje);
}

// Bloquea el botón y cambia su texto a "Verificando…" mientras espera respuesta para evitar que el usuario dé muchos clics seguidos
function ocupado(si) {
  boton.disabled = si;
  document.getElementById('btn-entrar-texto').textContent = si ? 'Verificando…' : 'Entrar';
  const icono = document.getElementById('btn-entrar-icono');
  icono.textContent = si ? 'progress_activity' : 'login';
  icono.classList.toggle('animate-spin', si);
}

/* ---------- 4. ENVÍO DEL FORMULARIO AL PRESIONAR "ENTRAR" ---------- */
form.addEventListener('submit', async (e) => {
  e.preventDefault(); // Evita que la página se recargue sola al enviar el formulario
  mostrarError('');
  if (!validar()) return; // Si faltó algún dato o está mal escrito, se detiene aquí

  ocupado(true); // Muestra el círculo girando en el botón
  // Envía el teléfono y la contraseña al servidor para comprobar si existen
  const r = await login(inputTel.value.trim(), inputPass.value);
  ocupado(false); // Regresa el botón a su estado normal

  // Si los datos no coinciden o hubo un problema, muestra el error y selecciona la contraseña para corregirla rápido
  if (!r.ok) {
    mostrarError(r.status === 401 ? 'Teléfono o contraseña incorrectos.' : r.error);
    inputPass.select();
    return;
  }

  // Si todo es correcto, guarda los datos del usuario en el navegador y lo lleva directo al Panel General
  guardarSesion(r.data);
  location.replace('panel.html');
});
