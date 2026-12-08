// ============================================================================
// PORTAL DE INCIDENCIAS URBANAS - ILUSTRE MUNICIPALIDAD DE COQUIMBO
// Producción: Conectado en tiempo real a NestJS + Prisma + PostgreSQL
// ============================================================================

function resolverApiBase() {
  if (typeof window !== 'undefined' && window.APP_API_URL) {
    return String(window.APP_API_URL).replace(/\/$/, '');
  }
  const { protocol, hostname, port } = window.location;
  // Si se abre como archivo local o desde un servidor dev distinto al puerto 3000
  if (protocol === 'file:') {
    return 'http://localhost:3000';
  }
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && port && port !== '3000') {
    return 'http://localhost:3000';
  }
  // En producción o servido directamente desde NestJS (mismo origen)
  return '';
}

const API_BASE = resolverApiBase();
const STORAGE_TOKEN_KEY = 'coquimbo_jwt_token';
const STORAGE_USER_KEY = 'coquimbo_auth_user';

const CATEGORIA_A_CUADRILLA = {
  'Aseo': 'ASEO-01',
  'Alumbrado Público': 'ALUM-01',
  'Parques y Jardines': 'PARQ-01',
  'Operaciones': 'OPER-02'
};

// Estado de aplicación (100% alimentado por la API real)
let incidenciasOperativas = [];
let cuadrillasCatalogo = [];
let authToken = localStorage.getItem(STORAGE_TOKEN_KEY) || null;
let authUser = null;

try {
  const savedUser = localStorage.getItem(STORAGE_USER_KEY);
  if (savedUser) authUser = JSON.parse(savedUser);
} catch {
  authUser = null;
}

let coordsActuales = { lat: -29.9533, lng: -71.3395 };
let archivoWebSeleccionado = null;
let archivoCuadrillaSeleccionado = null;
let ordenCuadrillaActivaId = null;

// ==================== INICIALIZACIÓN ====================
window.addEventListener('DOMContentLoaded', async () => {
  actualizarContadorTexto();
  actualizarBadgeGpsWeb();

  await verificarSesionGuardada();
  actualizarHeaderAuth();
  await sincronizarRutaActual(false);
});

window.addEventListener('popstate', () => {
  sincronizarRutaActual(false);
});

function actualizarUrlNavegador(ruta, push = true) {
  if (window.location.protocol === 'file:') return;
  if (window.location.pathname === ruta) return;
  try {
    if (push) window.history.pushState({}, '', ruta);
    else window.history.replaceState({}, '', ruta);
  } catch {}
}

async function sincronizarRutaActual(push = false) {
  const path = window.location.pathname;
  const esRutaPrivada = path === '/panel' || path === '/cuadrilla';

  if (esRutaPrivada) {
    if (authToken && authUser && esRolFuncionario(authUser.rol)) {
      await abrirPanelSegunRol(push);
    } else {
      irAPortalPublico(false);
      abrirModalLogin();
    }
    return;
  }

  if (authToken && authUser && esRolFuncionario(authUser.rol) && path !== '/') {
    await abrirPanelSegunRol(false);
  } else {
    irAPortalPublico(false);
  }
}

// ==================== UTILIDADES ====================
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function esRolFuncionario(rol) {
  return (
    rol === 'analista_infraestructura' ||
    rol === 'coordinador_obras' ||
    rol === 'cuadrilla'
  );
}

function esDentroDeCoquimbo(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  const enCajaGeneral = lat >= -30.35 && lat <= -29.931 && lng >= -71.55 && lng <= -71.15;
  const esBordeSurLaSerena = lat > -29.94 && lng > -71.26;
  return enCajaGeneral && !esBordeSurLaSerena;
}

function esImagenArchivoValida(file) {
  if (!file) return false;
  const mimeOk = file.type === 'image/jpeg' || file.type === 'image/png';
  const extOk = /\.(jpg|jpeg|png)$/i.test(file.name || '');
  return mimeOk && extOk;
}

function formatearFecha(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('es-CL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function construirUrlImagen(url) {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  if (url.startsWith('/uploads/')) return `${API_BASE}${url}`;
  return null;
}

function renderizarMiniaturaEvidencia(url, etiqueta, claseImg = 'w-16 h-16') {
  if (!url) return '';
  const fullUrl = construirUrlImagen(url);
  if (fullUrl) {
    return `
      <button type="button" onclick="abrirModalImagen('${escapeHtml(fullUrl)}', '${escapeHtml(etiqueta)}')" class="group relative inline-block rounded-lg overflow-hidden border border-slate-200 hover:border-muni-emerald transition shrink-0" title="Ampliar fotografía">
        <img src="${escapeHtml(fullUrl)}" alt="${escapeHtml(etiqueta)}" class="${claseImg} object-cover" onerror="this.parentElement.outerHTML='<span class=\\'inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-600 font-mono text-[10px]\\'><i class=\\'ph ph-image\\'></i> ${escapeHtml(url)}</span>'">
        <span class="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/30 flex items-center justify-center transition">
          <i class="ph ph-magnifying-glass-plus text-white opacity-0 group-hover:opacity-100 text-base"></i>
        </span>
      </button>
    `;
  }
  return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 font-mono text-[10px]"><i class="ph ph-image"></i> ${escapeHtml(url)}</span>`;
}

function obtenerEstilosEstado(estado) {
  switch (estado) {
    case 'Ingresada': return 'bg-purple-100 text-purple-800 border border-purple-200';
    case 'Validada': return 'bg-teal-100 text-teal-800 border border-teal-200';
    case 'En espera': return 'bg-amber-100 text-amber-800 border border-amber-200';
    case 'Asignada': return 'bg-blue-100 text-blue-800 border border-blue-200';
    case 'En reparación': return 'bg-sky-100 text-sky-900 border border-sky-300';
    case 'Pendiente de validación': return 'bg-indigo-100 text-indigo-800 border border-indigo-200';
    case 'Cerrada': return 'bg-emerald-100 text-emerald-800 border border-emerald-200';
    case 'Descartada':
    case 'Descartada_GPS': return 'bg-rose-100 text-rose-800 border border-rose-200';
    default: return 'bg-slate-100 text-slate-700 border border-slate-200';
  }
}

function obtenerEtiquetaRol(rol) {
  const mapa = {
    analista_infraestructura: 'Analista de Infraestructura',
    coordinador_obras: 'Coordinador de Obras',
    cuadrilla: 'Cuadrilla en Terreno',
    administrador: 'Administrador',
    ciudadano: 'Ciudadano'
  };
  return mapa[rol] || rol;
}

function abrirModalImagen(url, titulo) {
  const modal = document.getElementById('modal-imagen');
  document.getElementById('modal-imagen-src').src = url;
  document.getElementById('modal-imagen-titulo').textContent = titulo || 'Evidencia Fotográfica';
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function cerrarModalImagen() {
  const modal = document.getElementById('modal-imagen');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  document.getElementById('modal-imagen-src').src = '';
}

function notificarToast(texto, esError = false) {
  const toast = document.getElementById('toast-msg');
  const icon = document.getElementById('toast-icon');
  document.getElementById('toast-text').textContent = texto;
  icon.className = esError
    ? 'ph ph-warning-circle text-rose-400 text-lg shrink-0'
    : 'ph ph-check-circle text-emerald-400 text-lg shrink-0';
  toast.classList.remove('hidden');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => toast.classList.add('hidden'), 3800);
}

async function apiFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (res.status === 401) {
    limpiarSesionLocal();
    actualizarHeaderAuth();
    irAPortalPublico();
  }

  if (!res.ok) {
    const msg = Array.isArray(data?.message)
      ? data.message.join(' ')
      : data?.message || `Error HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

// ==================== VISTAS & RUTEO POR ROL ====================
function mostrarVistaUnica(idVista) {
  document.querySelectorAll('.app-view').forEach(el => el.classList.add('hidden'));
  const target = document.getElementById(idVista);
  if (target) target.classList.remove('hidden');

  const btnPanel = document.getElementById('btn-nav-panel');
  const btnPub = document.getElementById('btn-nav-publico');
  if (btnPanel && btnPub) {
    const enPublico = idVista === 'vista-publica';
    btnPanel.className = enPublico
      ? 'px-3 py-2 rounded-xl bg-muni-navyLight hover:bg-white/15 border border-slate-600/60 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition'
      : 'px-3 py-2 rounded-xl bg-muni-emerald hover:bg-muni-emeraldDark text-white text-xs font-bold flex items-center gap-1.5 shadow transition';
    btnPub.className = enPublico
      ? 'px-3 py-2 rounded-xl bg-muni-emerald hover:bg-muni-emeraldDark text-white text-xs font-bold flex items-center gap-1.5 shadow transition'
      : 'px-3 py-2 rounded-xl bg-muni-navyLight hover:bg-white/15 border border-slate-600/60 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition';
  }
}

function irAPortalPublico(actualizarUrl = true) {
  mostrarVistaUnica('vista-publica');
  if (actualizarUrl) actualizarUrlNavegador('/', true);
}

async function abrirPanelSegunRol(actualizarUrl = true) {
  if (!authToken || !authUser) {
    abrirModalLogin();
    return;
  }

  await cargarBandejaOperativa(false);

  if (authUser.rol === 'analista_infraestructura' || authUser.rol === 'coordinador_obras') {
    configurarEncabezadoBackoffice();
    renderizarTablaBackoffice();
    mostrarVistaUnica('vista-backoffice');
    actualizarUrlNavegador('/panel', actualizarUrl);
  } else if (authUser.rol === 'cuadrilla') {
    const cod = authUser.codigo_cuadrilla || 'TERRENO';
    document.getElementById('cuadrilla-header-titulo').textContent = `Cuadrilla ${cod}`;
    document.getElementById('cuadrilla-header-subtitulo').textContent = `Responsable: ${authUser.nombre}`;
    actualizarSelectorCuadrilla();
    mostrarVistaUnica('vista-cuadrilla');
    actualizarUrlNavegador('/cuadrilla', actualizarUrl);
  } else {
    irAPortalPublico(actualizarUrl);
  }
}

function cambiarTabMovilPublico(tab) {
  const esReporte = tab === 'reporte';
  const colReporte = document.getElementById('col-publico-reporte');
  const colSeg = document.getElementById('col-publico-seguimiento');
  const btnRep = document.getElementById('mobile-tab-reporte');
  const btnSeg = document.getElementById('mobile-tab-seguimiento');

  if (esReporte) {
    colReporte.classList.remove('hidden');
    colSeg.classList.add('hidden', 'lg:block');
    btnRep.className = 'py-2.5 rounded-xl bg-muni-navy text-white shadow-xs flex items-center justify-center gap-1.5 transition';
    btnSeg.className = 'py-2.5 rounded-xl text-slate-600 flex items-center justify-center gap-1.5 transition';
  } else {
    colReporte.classList.add('hidden', 'lg:block');
    colSeg.classList.remove('hidden');
    btnRep.className = 'py-2.5 rounded-xl text-slate-600 flex items-center justify-center gap-1.5 transition';
    btnSeg.className = 'py-2.5 rounded-xl bg-muni-navy text-white shadow-xs flex items-center justify-center gap-1.5 transition';
  }
}

// ==================== AUTENTICACIÓN JWT ====================
function guardarSesionLocal(token, user) {
  authToken = token;
  authUser = user;
  localStorage.setItem(STORAGE_TOKEN_KEY, token);
  localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(user));
}

function limpiarSesionLocal() {
  authToken = null;
  authUser = null;
  incidenciasOperativas = [];
  localStorage.removeItem(STORAGE_TOKEN_KEY);
  localStorage.removeItem(STORAGE_USER_KEY);
}

async function verificarSesionGuardada() {
  if (!authToken) return;
  try {
    const me = await apiFetch('/auth/me');
    authUser = me;
    localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(me));
  } catch {
    limpiarSesionLocal();
  }
}

function actualizarHeaderAuth() {
  const btnLogin = document.getElementById('btn-abrir-login');
  const authControls = document.getElementById('header-auth-controls');
  if (authToken && authUser && esRolFuncionario(authUser.rol)) {
    btnLogin.classList.add('hidden');
    authControls.classList.remove('hidden');
    authControls.classList.add('flex');
    document.getElementById('header-user-name').textContent = authUser.nombre;
    document.getElementById('header-user-role').textContent = obtenerEtiquetaRol(authUser.rol);
  } else {
    btnLogin.classList.remove('hidden');
    authControls.classList.add('hidden');
    authControls.classList.remove('flex');
  }
}

function abrirModalLogin() {
  const modal = document.getElementById('modal-login');
  document.getElementById('login-modal-error').classList.add('hidden');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => document.getElementById('login-correo')?.focus(), 50);
}

function cerrarModalLogin() {
  const modal = document.getElementById('modal-login');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

async function procesarLogin(event) {
  event.preventDefault();
  const correo = document.getElementById('login-correo').value.trim();
  const password = document.getElementById('login-password').value;
  const errBox = document.getElementById('login-modal-error');
  const btn = document.getElementById('btn-login-submit');

  errBox.classList.add('hidden');
  btn.disabled = true;

  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo, password })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.message || 'Credenciales incorrectas.');
    }

    if (!esRolFuncionario(data.user?.rol)) {
      throw new Error('Esta cuenta no corresponde a un perfil funcionario operativo.');
    }

    guardarSesionLocal(data.access_token, data.user);
    actualizarHeaderAuth();
    cerrarModalLogin();
    document.getElementById('form-login-modal').reset();

    notificarToast(`Sesión iniciada: ${data.user.nombre}`);
    await abrirPanelSegunRol();
  } catch (err) {
    errBox.textContent = err.message || 'No se pudo conectar con el servidor de autenticación.';
    errBox.classList.remove('hidden');
  } finally {
    btn.disabled = false;
  }
}

function cerrarSesion() {
  limpiarSesionLocal();
  actualizarHeaderAuth();
  irAPortalPublico();
  notificarToast('Sesión cerrada correctamente');
}

// ==================== PORTAL PÚBLICO CIUDADANO ====================
function capturarGPSReal() {
  if (!navigator.geolocation) {
    notificarToast('Tu navegador no soporta Geolocalización HTML5.', true);
    return;
  }

  const btn = document.getElementById('btn-gps-real');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="ph ph-spinner animate-spin"></i> Detectando...';
  }

  navigator.geolocation.getCurrentPosition(
    pos => {
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      const sectorInput = document.getElementById('vecino-sector');
      const ref = sectorInput.value.trim() || `Ubicación GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
      setCoordenadasVecino(lat, lng, ref);

      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="ph ph-crosshair"></i> Detectar mi GPS';
      }

      const valido = esDentroDeCoquimbo(lat, lng);
      notificarToast(
        valido
          ? 'Ubicación GPS real capturada dentro de Coquimbo'
          : 'Ubicación GPS fuera de los límites comunales de Coquimbo',
        !valido
      );
    },
    err => {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="ph ph-crosshair"></i> Detectar mi GPS';
      }
      notificarToast(`No se pudo obtener ubicación GPS (${err.message}).`, true);
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  );
}

function setCoordenadasVecino(lat, lng, sector) {
  coordsActuales = { lat: Number(lat), lng: Number(lng) };
  document.getElementById('vecino-coords').value = `${coordsActuales.lat.toFixed(4)}, ${coordsActuales.lng.toFixed(4)}`;
  if (sector !== undefined) {
    document.getElementById('vecino-sector').value = sector;
  }
  actualizarBadgeGpsWeb();
}

function actualizarBadgeGpsWeb() {
  const valido = esDentroDeCoquimbo(coordsActuales.lat, coordsActuales.lng);
  const badge = document.getElementById('badge-gps-vecino');
  const pin = document.getElementById('pin-mapa-publico');
  const alerta = document.getElementById('alerta-validacion-vecino');

  if (valido) {
    badge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800';
    badge.textContent = '✓ Dentro de Límite Comunal (Coquimbo)';
    if (pin) pin.className = 'relative w-9 h-9 rounded-full bg-muni-emerald text-white flex items-center justify-center shadow-lg ring-4 ring-white/80';
    alerta.classList.add('hidden');
  } else {
    badge.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800';
    badge.textContent = '✕ Fuera de Límite Comunal';
    if (pin) pin.className = 'relative w-9 h-9 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-lg ring-4 ring-white/80';
    mostrarAlertaFormulario(
      'error',
      `<strong>Ubicación fuera de Coquimbo:</strong> Las coordenadas (<code>${coordsActuales.lat.toFixed(4)}, ${coordsActuales.lng.toFixed(4)}</code>) no pertenecen a la comuna. Los reportes fuera de límite se descartan automáticamente por geofencing.`
    );
  }
}

function seleccionarCategoriaPublica(categoria, btnEl) {
  document.getElementById('vecino-categoria').value = categoria;
  sincronizarBotonesCategoria(categoria);
}

function sincronizarBotonesCategoria(categoria) {
  document.querySelectorAll('.cat-btn').forEach(btn => {
    const activo = btn.dataset.cat === categoria;
    btn.className = activo
      ? 'cat-btn p-2.5 rounded-xl border-2 border-emerald-600 bg-emerald-50 text-emerald-900 text-left flex items-center gap-2 transition'
      : 'cat-btn p-2.5 rounded-xl border border-slate-200 hover:border-slate-300 bg-white text-slate-700 text-left flex items-center gap-2 transition';
    const span = btn.querySelector('span');
    if (span) span.className = activo ? 'text-xs font-bold leading-tight' : 'text-xs font-semibold leading-tight';
  });
}

function actualizarContadorTexto() {
  const txt = document.getElementById('vecino-descripcion').value.trim();
  const contador = document.getElementById('contador-caracteres');
  contador.textContent = `${txt.length} / mín. 20 caracteres`;
  contador.className =
    txt.length >= 20
      ? 'text-xs font-mono font-semibold text-emerald-700'
      : 'text-xs font-mono font-bold text-rose-600';
}

function manejarArchivoVecinoWeb(input) {
  const file = input.files?.[0] || null;
  const nombreEl = document.getElementById('vecino-archivo-nombre');
  const estadoEl = document.getElementById('estado-archivo-vecino');
  const previewWrap = document.getElementById('preview-vecino-web-wrap');
  const previewImg = document.getElementById('preview-vecino-web-img');
  const previewMeta = document.getElementById('preview-vecino-web-meta');

  if (!file) {
    archivoWebSeleccionado = null;
    nombreEl.textContent = 'Tomar o adjuntar fotografía (.jpg o .png)';
    estadoEl.textContent = 'Obligatoria';
    estadoEl.className = 'text-xs font-semibold text-slate-500';
    previewWrap.classList.add('hidden');
    return;
  }

  if (!esImagenArchivoValida(file)) {
    archivoWebSeleccionado = null;
    input.value = '';
    nombreEl.textContent = file.name;
    estadoEl.textContent = '✕ Formato inválido';
    estadoEl.className = 'text-xs font-bold text-rose-600';
    previewWrap.classList.add('hidden');
    mostrarAlertaFormulario(
      'warning',
      `<strong>Formato no permitido:</strong> El archivo <code>${escapeHtml(file.name)}</code> no es una imagen válida. Adjunta un archivo <code>.jpg</code> o <code>.png</code>.`
    );
    return;
  }

  archivoWebSeleccionado = file;
  nombreEl.textContent = file.name;
  estadoEl.textContent = '✓ Imagen válida';
  estadoEl.className = 'text-xs font-semibold text-emerald-700';
  previewImg.src = URL.createObjectURL(file);
  previewMeta.textContent = `${file.name} · ${(file.size / 1024).toFixed(1)} KB`;
  previewWrap.classList.remove('hidden');
  if (esDentroDeCoquimbo(coordsActuales.lat, coordsActuales.lng)) {
    document.getElementById('alerta-validacion-vecino').classList.add('hidden');
  }
}

function mostrarAlertaFormulario(tipo, htmlMsg) {
  const alerta = document.getElementById('alerta-validacion-vecino');
  alerta.classList.remove('hidden');
  if (tipo === 'error') {
    alerta.className = 'p-4 rounded-xl border bg-rose-50 border-rose-300 text-rose-800 text-xs leading-relaxed';
  } else if (tipo === 'warning') {
    alerta.className = 'p-4 rounded-xl border bg-amber-50 border-amber-300 text-amber-900 text-xs leading-relaxed';
  } else {
    alerta.className = 'p-4 rounded-xl border bg-emerald-50 border-emerald-300 text-emerald-900 text-xs leading-relaxed';
  }
  alerta.innerHTML = htmlMsg;
}

async function procesarEnvioVecino(e) {
  if (e) e.preventDefault();

  const sector = document.getElementById('vecino-sector').value.trim();
  const categoria = document.getElementById('vecino-categoria').value;
  const correo = document.getElementById('vecino-correo').value.trim();
  const descripcion = document.getElementById('vecino-descripcion').value.trim();
  const btn = document.getElementById('btn-submit-vecino');

  if (sector.length < 3) {
    mostrarAlertaFormulario('error', 'Indica la dirección o sector de referencia del incidente.');
    return;
  }
  if (!correo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    mostrarAlertaFormulario('error', 'Ingresa un correo electrónico válido para recibir notificaciones de estado.');
    return;
  }
  if (descripcion.length < 20) {
    mostrarAlertaFormulario('error', 'La descripción detallada debe tener al menos 20 caracteres.');
    return;
  }
  if (!archivoWebSeleccionado || !esImagenArchivoValida(archivoWebSeleccionado)) {
    mostrarAlertaFormulario('warning', 'Debes adjuntar obligatoriamente una fotografía en formato <code>.jpg</code> o <code>.png</code>.');
    return;
  }

  const formData = new FormData();
  formData.append('categoria', categoria);
  formData.append('sector', sector);
  formData.append('latitud', String(coordsActuales.lat));
  formData.append('longitud', String(coordsActuales.lng));
  formData.append('descripcion', descripcion);
  formData.append('correo_ciudadano', correo);
  formData.append('foto', archivoWebSeleccionado);

  btn.disabled = true;
  try {
    const res = await fetch(`${API_BASE}/incidencias`, {
      method: 'POST',
      body: formData
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(Array.isArray(data?.message) ? data.message.join(' ') : data?.message || 'Error al registrar reporte.');
    }

    const codigo = data.codigo_seguimiento;
    document.getElementById('input-buscador-codigo').value = codigo;
    await buscarEstadoReclamo();

    if (data.bloqueado_gps || data.estado === 'Descartada_GPS') {
      mostrarAlertaFormulario(
        'error',
        `<strong>Descartado por Geofencing GPS:</strong> El código <code>${escapeHtml(codigo)}</code> quedó fuera del límite comunal de Coquimbo y no ingresó a las bandejas operativas.`
      );
      notificarToast(`Reporte ${codigo} descartado por ubicación fuera de Coquimbo`, true);
    } else {
      mostrarAlertaFormulario(
        'ok',
        `<strong>¡Reporte ingresado correctamente!</strong> Guarda tu código de seguimiento: <code class="font-bold text-emerald-950">${escapeHtml(codigo)}</code>. Te notificaremos las actualizaciones a <strong>${escapeHtml(correo)}</strong>.`
      );
      notificarToast(`Reporte ${codigo} registrado con éxito`);

      document.getElementById('vecino-descripcion').value = '';
      document.getElementById('vecino-foto-file').value = '';
      manejarArchivoVecinoWeb(document.getElementById('vecino-foto-file'));
      actualizarContadorTexto();

      // En pantallas móviles, cambiar al tab de seguimiento para ver el comprobante
      if (window.innerWidth < 1024) {
        cambiarTabMovilPublico('seguimiento');
      }
    }
  } catch (err) {
    mostrarAlertaFormulario('error', `<strong>Error al enviar reporte:</strong> ${escapeHtml(err.message)}`);
    notificarToast(err.message || 'No se pudo conectar con el servidor', true);
  } finally {
    btn.disabled = false;
  }
}

// ==================== BUSCADOR PÚBLICO DE TRAZABILIDAD ====================
function cargarCodigoRapido(cod) {
  document.getElementById('input-buscador-codigo').value = cod;
  buscarEstadoReclamo();
}

async function buscarEstadoReclamo() {
  const cod = document.getElementById('input-buscador-codigo').value.trim().toUpperCase();
  const box = document.getElementById('resultado-buscador-box');
  if (!cod) {
    box.innerHTML = '<p class="text-slate-500">Ingresa un código de seguimiento para consultar el estado de tu reporte.</p>';
    return;
  }

  box.innerHTML = '<p class="text-slate-500 flex items-center gap-1.5"><i class="ph ph-spinner animate-spin"></i> Consultando reporte...</p>';

  try {
    const res = await fetch(`${API_BASE}/incidencias/seguimiento/${encodeURIComponent(cod)}`);
    const item = await res.json();
    if (!res.ok) {
      box.innerHTML = `<p class="text-rose-600 font-semibold">${escapeHtml(item?.message || `No se encontró el código "${cod}".`)}</p>`;
      return;
    }

    const badgeClase = obtenerEstilosEstado(item.estado);
    const cuadrillaCod = item.ordenes_trabajo?.cuadrillas?.codigo_cuadrilla || null;
    const fotoFinal = item.ordenes_trabajo?.foto_final_url || null;
    const comentarioCierre = item.ordenes_trabajo?.comentario_cierre || null;
    const fechaCierre = item.ordenes_trabajo?.fecha_cierre || null;

    box.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
        <div>
          <span class="font-mono font-extrabold text-sm text-muni-navy">${escapeHtml(item.codigo_seguimiento)}</span>
          <span class="text-slate-400 ml-1">· ${escapeHtml(formatearFecha(item.fecha_ingreso))}</span>
        </div>
        <span class="px-2.5 py-0.5 rounded-full font-bold text-[11px] ${badgeClase}">${escapeHtml(item.estado)}</span>
      </div>

      <div class="flex items-start gap-3 pt-1">
        ${renderizarMiniaturaEvidencia(item.foto_inicial_url, `Evidencia inicial ${item.codigo_seguimiento}`, 'w-16 h-16')}
        <div class="space-y-1 text-slate-700 min-w-0 flex-1">
          <p><strong>Categoría:</strong> ${escapeHtml(item.categoria)} <span class="text-[11px] text-slate-500">(${escapeHtml(item.gravedad || 'Rutina')})</span></p>
          <p><strong>Ubicación:</strong> ${escapeHtml(item.sector)}</p>
          <p class="font-mono text-[10px] text-slate-500">GPS: ${Number(item.latitud).toFixed(4)}, ${Number(item.longitud).toFixed(4)}</p>
          <p><strong>Cuadrilla asignada:</strong> ${cuadrillaCod ? `<span class="font-mono font-bold text-blue-700">${escapeHtml(cuadrillaCod)}</span>` : 'Pendiente de despacho'}</p>
        </div>
      </div>

      <p class="text-slate-600 bg-white p-2.5 rounded-lg border border-slate-200 italic">"${escapeHtml(item.descripcion)}"</p>

      ${item.estado === 'Cerrada' ? `
        <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <p class="font-bold text-[11px] uppercase flex items-center gap-1"><i class="ph ph-check-circle text-emerald-600 text-sm"></i> Resolución / Cierre Validado</p>
            ${fechaCierre ? `<span class="text-[10px] text-emerald-700 font-mono">${escapeHtml(formatearFecha(fechaCierre))}</span>` : ''}
          </div>
          <p class="text-xs">${escapeHtml(comentarioCierre || 'Trabajo finalizado y validado por Coordinación de Obras.')}</p>
          ${fotoFinal ? `
            <div class="flex items-center gap-2.5 pt-1">
              ${renderizarMiniaturaEvidencia(fotoFinal, `Evidencia final ${item.codigo_seguimiento}`, 'w-20 h-20')}
              <span class="text-[10px] text-emerald-800 font-medium">Fotografía final verificada</span>
            </div>
          ` : ''}
        </div>
      ` : item.estado === 'Pendiente de validación' ? `
        <div class="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 space-y-1">
          <p class="font-bold text-[11px] uppercase"><i class="ph ph-hourglass-medium"></i> Trabajo finalizado · En validación final</p>
          ${comentarioCierre ? `<p>${escapeHtml(comentarioCierre)}</p>` : ''}
        </div>
      ` : item.estado === 'Descartada_GPS' ? `
        <div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
          <p class="font-bold text-[11px] uppercase">✕ Descartado por Geofencing GPS</p>
          <p class="mt-0.5">Coordenadas fuera del límite territorial de Coquimbo.</p>
        </div>
      ` : item.estado === 'Descartada' ? `
        <div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
          <p class="font-bold text-[11px] uppercase">✕ Descartado por Pertinencia</p>
          <p class="mt-0.5">El reporte no corresponde a competencia de la Dirección de Aseo y Ornato.</p>
        </div>
      ` : ''}
    `;
  } catch {
    box.innerHTML = '<p class="text-rose-600 font-semibold">No se pudo conectar con el servidor. Verifica que la API esté activa.</p>';
  }
}

// ==================== CARGA DE BANDEJA OPERATIVA (JWT) ====================
async function cargarBandejaOperativa(mostrarNotificacion = false) {
  if (!authToken || !authUser) return;
  try {
    const [incidencias, cuadrillas] = await Promise.all([
      apiFetch('/incidencias'),
      apiFetch('/incidencias/cuadrillas')
    ]);
    incidenciasOperativas = (incidencias || []).filter(
      i => i.dentro_de_coquimbo !== false && i.estado !== 'Descartada_GPS'
    );
    cuadrillasCatalogo = cuadrillas || [];

    if (authUser.rol === 'analista_infraestructura' || authUser.rol === 'coordinador_obras') {
      renderizarTablaBackoffice();
    }
    if (authUser.rol === 'cuadrilla') {
      actualizarSelectorCuadrilla();
    }
    if (mostrarNotificacion) {
      notificarToast(`Datos actualizados (${incidenciasOperativas.length} incidencias activas)`);
    }
  } catch (err) {
    notificarToast(err.message || 'Error al cargar datos operativos', true);
  }
}

// ==================== BACK-OFFICE MUNICIPAL (ANALISTA / COORDINADOR) ====================
function configurarEncabezadoBackoffice() {
  if (!authUser) return;
  const esAnalista = authUser.rol === 'analista_infraestructura';
  document.getElementById('bo-role-badge').textContent = obtenerEtiquetaRol(authUser.rol);
  document.getElementById('bo-user-info').innerHTML = `<strong>${escapeHtml(authUser.nombre)}</strong> · ${escapeHtml(authUser.correo)}`;

  if (esAnalista) {
    document.getElementById('bo-panel-title').textContent = 'Bandeja Analista de Infraestructura · Validación de Pertinencia';
    document.getElementById('bo-panel-subtitle').textContent = 'Evalúa la pertinencia municipal de cada reporte ingresado (aprobar a Validada o descartar a Descartada).';
    document.getElementById('kpi-label-1').textContent = 'Ingresadas (Por Evaluar)';
    document.getElementById('kpi-label-2').textContent = 'Validadas (Aprobadas)';
    document.getElementById('kpi-label-3').textContent = 'En Gestión / Terreno';
    document.getElementById('kpi-label-4').textContent = 'Cerradas';
    document.getElementById('kpi-label-5').textContent = 'Descartadas';
  } else {
    document.getElementById('bo-panel-title').textContent = 'Bandeja Coordinador de Obras · Gravedad, Cuadrillas y Cierre';
    document.getElementById('bo-panel-subtitle').textContent = 'Define gravedad (Crítica/Rutina), envía a espera (24h), asigna cuadrilla según categoría y valida el cierre con evidencia fotográfica.';
    document.getElementById('kpi-label-1').textContent = 'Validadas (Por Coordinar)';
    document.getElementById('kpi-label-2').textContent = 'En Espera (Ciclo 24h)';
    document.getElementById('kpi-label-3').textContent = 'En Terreno (Asig./Rep.)';
    document.getElementById('kpi-label-4').textContent = 'Pendiente Validación';
    document.getElementById('kpi-label-5').textContent = 'Cerradas con Foto';
  }
}

function renderizarTablaBackoffice() {
  if (!authUser) return;
  const tbody = document.getElementById('tbody-oirs');
  const filtro = document.getElementById('filtro-bandeja-oirs')?.value || 'TODAS';
  const esAnalista = authUser.rol === 'analista_infraestructura';
  const esCoordinador = authUser.rol === 'coordinador_obras';

  if (esAnalista) {
    document.getElementById('kpi-count-1').textContent = incidenciasOperativas.filter(i => i.estado === 'Ingresada').length;
    document.getElementById('kpi-count-2').textContent = incidenciasOperativas.filter(i => i.estado === 'Validada').length;
    document.getElementById('kpi-count-3').textContent = incidenciasOperativas.filter(i => ['En espera', 'Asignada', 'En reparación', 'Pendiente de validación'].includes(i.estado)).length;
    document.getElementById('kpi-count-4').textContent = incidenciasOperativas.filter(i => i.estado === 'Cerrada').length;
    document.getElementById('kpi-count-5').textContent = incidenciasOperativas.filter(i => i.estado === 'Descartada').length;
  } else {
    document.getElementById('kpi-count-1').textContent = incidenciasOperativas.filter(i => i.estado === 'Validada').length;
    document.getElementById('kpi-count-2').textContent = incidenciasOperativas.filter(i => i.estado === 'En espera').length;
    document.getElementById('kpi-count-3').textContent = incidenciasOperativas.filter(i => i.estado === 'Asignada' || i.estado === 'En reparación').length;
    document.getElementById('kpi-count-4').textContent = incidenciasOperativas.filter(i => i.estado === 'Pendiente de validación').length;
    document.getElementById('kpi-count-5').textContent = incidenciasOperativas.filter(i => i.estado === 'Cerrada').length;
  }

  const lista = incidenciasOperativas.filter(item => (filtro === 'TODAS' ? true : item.estado === filtro));
  tbody.innerHTML = '';

  if (lista.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="p-8 text-center text-slate-400 italic">No hay registros operativos para el filtro seleccionado.</td></tr>';
    return;
  }

  lista.forEach(item => {
    const tr = document.createElement('tr');
    tr.className = 'hover:bg-slate-50 transition';

    const cuadAsignada = item.ordenes_trabajo?.cuadrillas;
    const codigoCuadrillaPermitida = CATEGORIA_A_CUADRILLA[item.categoria] || null;
    const cuadrillasPermitidas = cuadrillasCatalogo.filter(c => c.codigo_cuadrilla === codigoCuadrillaPermitida);

    // Columna 3: Pertinencia (solo analista_infraestructura)
    const estadosAnalistaEditables = ['Ingresada', 'Validada', 'Descartada'];
    let colPertinencia = '';
    if (esAnalista && estadosAnalistaEditables.includes(item.estado)) {
      colPertinencia = `
        <div class="flex flex-col gap-1.5">
          <button type="button" onclick="evaluarPertinencia(${item.id_incidencia}, true)" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition ${item.estado === 'Validada' ? 'bg-teal-600 text-white' : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300'}">
            <i class="ph ph-check-circle"></i> Aprobar (Validada)
          </button>
          <button type="button" onclick="evaluarPertinencia(${item.id_incidencia}, false)" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition ${item.estado === 'Descartada' ? 'bg-rose-600 text-white' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'}">
            <i class="ph ph-x-circle"></i> Descartar
          </button>
        </div>
      `;
    } else if (item.estado === 'Ingresada') {
      colPertinencia = '<span class="text-[11px] font-semibold text-purple-700">Pendiente de Analista</span>';
    } else if (item.estado === 'Descartada') {
      colPertinencia = '<span class="text-[11px] font-bold text-rose-600">✕ No municipal</span>';
    } else {
      colPertinencia = '<span class="text-[11px] font-bold text-emerald-700">✓ Competencia Aprobada</span>';
    }

    // Columna 4: Gravedad (solo coordinador_obras)
    const puedeEditarGravedad = esCoordinador && ['Validada', 'En espera', 'Asignada'].includes(item.estado);
    const colGravedad = puedeEditarGravedad
      ? `
        <select onchange="cambiarGravedadCoordinador(${item.id_incidencia}, this.value)" class="border rounded-lg px-2 py-1.5 text-xs font-bold ${item.gravedad === 'Crítica' ? 'bg-rose-50 text-rose-700 border-rose-300' : 'bg-slate-50 text-slate-700 border-slate-300'}">
          <option value="Rutina" ${item.gravedad === 'Rutina' ? 'selected' : ''}>Rutina (Cola 24h)</option>
          <option value="Crítica" ${item.gravedad === 'Crítica' ? 'selected' : ''}>🔥 Crítica (Urgente)</option>
        </select>
      `
      : `
        <span class="px-2 py-1 rounded-lg text-[11px] font-bold inline-block ${item.gravedad === 'Crítica' ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-slate-100 text-slate-600'}">
          ${item.gravedad === 'Crítica' ? '🔥 Crítica' : 'Rutina'}
        </span>
      `;

    // Columna 6: Coordinación / Cuadrilla / Cierre
    let colAccion = '';
    if (item.estado === 'Cerrada') {
      colAccion = `
        <div class="space-y-1.5">
          <span class="text-emerald-700 font-bold text-[11px] flex items-center gap-1">
            <i class="ph ph-check-circle text-sm"></i> Cerrada (${escapeHtml(cuadAsignada?.codigo_cuadrilla || 'Cuadrilla')})
          </span>
          ${item.ordenes_trabajo?.foto_final_url ? renderizarMiniaturaEvidencia(item.ordenes_trabajo.foto_final_url, `Cierre ${item.codigo_seguimiento}`, 'w-12 h-12') : ''}
        </div>
      `;
    } else if (item.estado === 'Descartada') {
      colAccion = '<span class="text-slate-400 italic text-[11px]">Sin asignación</span>';
    } else if (item.estado === 'Ingresada') {
      colAccion = '<span class="text-slate-400 italic text-[11px]">Esperando validación del Analista</span>';
    } else if (item.estado === 'Pendiente de validación') {
      const fotoFinal = item.ordenes_trabajo?.foto_final_url;
      const coment = item.ordenes_trabajo?.comentario_cierre || '';
      if (esCoordinador) {
        colAccion = `
          <div class="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 space-y-2 max-w-[260px]">
            <div class="flex items-start gap-2">
              ${fotoFinal ? renderizarMiniaturaEvidencia(fotoFinal, `Evidencia final ${item.codigo_seguimiento}`, 'w-12 h-12') : ''}
              <div class="min-w-0 flex-1">
                <p class="font-bold text-indigo-900 text-[11px]">${escapeHtml(cuadAsignada?.codigo_cuadrilla || 'Cuadrilla')} solicita cierre</p>
                <p class="text-[10px] text-slate-600">"${escapeHtml(coment)}"</p>
              </div>
            </div>
            <div class="flex gap-1.5">
              <button type="button" onclick="validarCierreCoordinador(${item.id_incidencia}, true)" class="flex-1 bg-muni-emerald hover:bg-muni-emeraldDark text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px] flex items-center justify-center gap-1 transition">
                <i class="ph ph-check-fat"></i> Validar Cierre
              </button>
              <button type="button" onclick="validarCierreCoordinador(${item.id_incidencia}, false)" class="px-2 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-[11px] font-bold transition">
                Devolver
              </button>
            </div>
          </div>
        `;
      } else {
        colAccion = `<span class="text-indigo-700 font-semibold text-[11px]">Pendiente validación Coordinador (${escapeHtml(cuadAsignada?.codigo_cuadrilla || '—')})</span>`;
      }
    } else if (item.estado === 'En reparación') {
      colAccion = `<span class="text-sky-800 font-bold text-[11px] flex items-center gap-1"><i class="ph ph-wrench"></i> En reparación por ${escapeHtml(cuadAsignada?.codigo_cuadrilla || 'Cuadrilla')}</span>`;
    } else if (esCoordinador) {
      if (cuadrillasPermitidas.length === 0) {
        colAccion = '<span class="text-amber-700 font-semibold text-[11px]">Categoría sin cuadrilla municipal</span>';
      } else {
        const opciones = cuadrillasPermitidas
          .map(c => `<option value="${c.id_cuadrilla}" ${cuadAsignada?.id_cuadrilla === c.id_cuadrilla ? 'selected' : ''}>${escapeHtml(c.codigo_cuadrilla)} · ${escapeHtml(c.responsable)}</option>`)
          .join('');
        colAccion = `
          <div class="space-y-1.5">
            <div class="flex items-center gap-1.5">
              <select id="select-cuad-${item.id_incidencia}" class="border border-slate-300 rounded-lg px-2 py-1 text-xs bg-white font-semibold text-slate-800">
                ${opciones}
              </select>
              <button type="button" onclick="asignarCuadrillaCoordinador(${item.id_incidencia})" class="bg-muni-navy hover:bg-muni-navyLight text-white font-bold px-2.5 py-1 rounded-lg text-xs transition shrink-0">
                Asignar
              </button>
            </div>
            ${item.estado !== 'En espera' ? `
              <button type="button" onclick="enviarListaEsperaCoordinador(${item.id_incidencia})" class="text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2 py-1 rounded-lg transition">
                ⏳ Enviar a En espera (24h)
              </button>
            ` : '<span class="text-[10px] font-semibold text-amber-700">En cola de espera 24h</span>'}
          </div>
        `;
      }
    } else {
      colAccion = cuadAsignada
        ? `<span class="font-mono font-bold text-blue-700">${escapeHtml(cuadAsignada.codigo_cuadrilla)}</span>`
        : '<span class="text-slate-400 italic text-[11px]">Pendiente de Coordinador</span>';
    }

    tr.innerHTML = `
      <td class="p-3.5 align-top">
        <span class="font-mono font-bold text-muni-navy block">${escapeHtml(item.codigo_seguimiento)}</span>
        <span class="text-[11px] text-slate-400 block">${escapeHtml(formatearFecha(item.fecha_ingreso))}</span>
      </td>
      <td class="p-3.5 align-top max-w-xs">
        <div class="flex items-start gap-2.5">
          ${renderizarMiniaturaEvidencia(item.foto_inicial_url, `Evidencia inicial ${item.codigo_seguimiento}`, 'w-11 h-11')}
          <div class="min-w-0">
            <span class="font-bold text-slate-800 block">${escapeHtml(item.categoria)}</span>
            <span class="text-[11px] text-slate-600 block">${escapeHtml(item.sector)}</span>
            <span class="font-mono text-[10px] text-slate-400 block">GPS: ${Number(item.latitud).toFixed(4)}, ${Number(item.longitud).toFixed(4)}</span>
          </div>
        </div>
      </td>
      <td class="p-3.5 align-top">${colPertinencia}</td>
      <td class="p-3.5 align-top">${colGravedad}</td>
      <td class="p-3.5 align-top">
        <span class="px-2.5 py-1 rounded-full text-[11px] font-bold inline-block ${obtenerEstilosEstado(item.estado)}">
          ${escapeHtml(item.estado)}
        </span>
      </td>
      <td class="p-3.5 align-top">${colAccion}</td>
    `;
    tbody.appendChild(tr);
  });
}

async function evaluarPertinencia(id, aprobar) {
  try {
    const actualizada = await apiFetch(`/incidencias/${id}/pertinencia`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ aprobar })
    });
    await cargarBandejaOperativa(false);
    notificarToast(
      aprobar
        ? `${actualizada.codigo_seguimiento} aprobada → Validada`
        : `${actualizada.codigo_seguimiento} descartada`,
      !aprobar
    );
  } catch (err) {
    notificarToast(err.message || 'Error al actualizar pertinencia', true);
  }
}

async function cambiarGravedadCoordinador(id, gravedad) {
  try {
    const actualizada = await apiFetch(`/incidencias/${id}/coordinacion`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gravedad })
    });
    await cargarBandejaOperativa(false);
    notificarToast(`Gravedad de ${actualizada.codigo_seguimiento} actualizada a ${gravedad}`);
  } catch (err) {
    notificarToast(err.message || 'Error al cambiar gravedad', true);
  }
}

async function enviarListaEsperaCoordinador(id) {
  try {
    const actualizada = await apiFetch(`/incidencias/${id}/coordinacion`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'espera' })
    });
    await cargarBandejaOperativa(false);
    notificarToast(`${actualizada.codigo_seguimiento} enviada a En espera (24h)`);
  } catch (err) {
    notificarToast(err.message || 'Error al enviar a espera', true);
  }
}

async function asignarCuadrillaCoordinador(id) {
  const select = document.getElementById(`select-cuad-${id}`);
  if (!select) return;
  const idCuadrilla = parseInt(select.value, 10);

  try {
    const actualizada = await apiFetch(`/incidencias/${id}/coordinacion`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'asignar', id_cuadrilla: idCuadrilla })
    });
    await cargarBandejaOperativa(false);
    const codCuad = actualizada.ordenes_trabajo?.cuadrillas?.codigo_cuadrilla || 'cuadrilla';
    notificarToast(`${actualizada.codigo_seguimiento} asignada a ${codCuad}`);
  } catch (err) {
    notificarToast(err.message || 'Error al asignar cuadrilla', true);
  }
}

async function validarCierreCoordinador(id, aprobarCierre) {
  try {
    const actualizada = await apiFetch(`/incidencias/${id}/coordinacion`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: aprobarCierre ? 'validar_cierre' : 'rechazar_cierre' })
    });
    await cargarBandejaOperativa(false);
    notificarToast(
      aprobarCierre
        ? `${actualizada.codigo_seguimiento} validada y CERRADA`
        : `${actualizada.codigo_seguimiento} devuelta a cuadrilla (En reparación)`,
      !aprobarCierre
    );
  } catch (err) {
    notificarToast(err.message || 'Error al validar cierre', true);
  }
}

// ==================== VISTA OPERATIVA CUADRILLA EN TERRENO ====================
function actualizarSelectorCuadrilla() {
  const select = document.getElementById('select-orden-cuadrilla');
  if (!select || !authUser) return;

  const codigoMiCuadrilla = authUser.codigo_cuadrilla;
  const ordenes = incidenciasOperativas.filter(i => {
    const tieneOrden = Boolean(i.ordenes_trabajo?.cuadrillas);
    const estadoRelevante = ['Asignada', 'En reparación', 'Pendiente de validación', 'Cerrada'].includes(i.estado);
    if (!tieneOrden || !estadoRelevante) return false;
    if (codigoMiCuadrilla) {
      return i.ordenes_trabajo.cuadrillas.codigo_cuadrilla === codigoMiCuadrilla;
    }
    return true;
  });

  const pesoEstado = {
    'En reparación': 1,
    'Asignada': 2,
    'Pendiente de validación': 3,
    'Cerrada': 4
  };
  ordenes.sort((a, b) => (pesoEstado[a.estado] || 9) - (pesoEstado[b.estado] || 9));

  const previoId = ordenCuadrillaActivaId || (select.value ? parseInt(select.value, 10) : null);
  select.innerHTML = '';

  if (ordenes.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = `Sin órdenes asignadas para ${codigoMiCuadrilla || 'tu cuadrilla'}`;
    select.appendChild(opt);
    cargarFichaCuadrilla();
    return;
  }

  ordenes.forEach(o => {
    const opt = document.createElement('option');
    opt.value = o.id_incidencia;
    opt.textContent = `${o.codigo_seguimiento} · ${o.categoria} (${o.estado})`;
    if (previoId && o.id_incidencia === previoId) opt.selected = true;
    select.appendChild(opt);
  });

  cargarFichaCuadrilla();
}

function cargarFichaCuadrilla() {
  const select = document.getElementById('select-orden-cuadrilla');
  const container = document.getElementById('ficha-cuadrilla-body');
  if (!select || !container) return;

  archivoCuadrillaSeleccionado = null;
  const id = parseInt(select.value, 10);
  const item = incidenciasOperativas.find(i => i.id_incidencia === id);
  ordenCuadrillaActivaId = item?.id_incidencia || null;

  if (!item) {
    container.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 space-y-2">
        <i class="ph ph-clipboard-text text-3xl text-slate-300"></i>
        <p class="font-semibold">No hay órdenes de trabajo asignadas a tu cuadrilla.</p>
      </div>
    `;
    return;
  }

  const esAsignada = item.estado === 'Asignada';
  const esEnReparacion = item.estado === 'En reparación';
  const esPendienteValidacion = item.estado === 'Pendiente de validación';
  const esCerrada = item.estado === 'Cerrada';
  const fotoFinalExistente = item.ordenes_trabajo?.foto_final_url || null;
  const comentarioExistente = item.ordenes_trabajo?.comentario_cierre || '';
  const mapsUrl = `https://www.google.com/maps?q=${Number(item.latitud)},${Number(item.longitud)}`;

  container.innerHTML = `
    <!-- Tarjeta de ubicación con pin de faena -->
    <div class="bg-white rounded-2xl overflow-hidden border border-slate-200 shadow-sm">
      <div class="h-28 relative bg-gradient-to-br from-slate-200 via-sky-100 to-emerald-100 flex items-center justify-center">
        <div class="absolute inset-0 opacity-25" style="background-image: linear-gradient(30deg, transparent 48%, #475569 49%, #475569 51%, transparent 52%), linear-gradient(120deg, transparent 48%, #475569 49%, #475569 51%, transparent 52%); background-size: 36px 36px;"></div>
        <div class="relative flex flex-col items-center">
          <div class="w-10 h-10 rounded-full bg-muni-navy text-emerald-300 flex items-center justify-center shadow-lg ring-4 ring-white/80">
            <i class="ph ph-map-pin-fill text-xl"></i>
          </div>
          <span class="mt-1 px-2.5 py-0.5 rounded-full bg-white/95 text-[10px] font-bold text-muni-navy shadow">Pin de Faena</span>
        </div>
        <span class="absolute top-3 right-3 px-2.5 py-1 rounded-full text-[11px] font-bold ${item.gravedad === 'Crítica' ? 'bg-rose-600 text-white' : 'bg-white text-slate-700 shadow'}">
          ${item.gravedad === 'Crítica' ? '🔥 Crítica' : 'Rutina'}
        </span>
        <a href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener" class="absolute bottom-2.5 right-3 px-2.5 py-1 rounded-lg bg-muni-navy hover:bg-muni-navyLight text-white text-[11px] font-bold flex items-center gap-1 shadow transition">
          <i class="ph ph-navigation-arrow"></i> Abrir Mapa
        </a>
      </div>
      <div class="p-4 space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="font-mono font-extrabold text-base text-muni-navy">${escapeHtml(item.codigo_seguimiento)}</span>
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold ${obtenerEstilosEstado(item.estado)}">${escapeHtml(item.estado)}</span>
        </div>
        <p class="font-bold text-slate-800 text-sm flex items-center gap-1.5"><i class="ph ph-map-pin text-emerald-600"></i> ${escapeHtml(item.sector)}</p>
        <p class="font-mono text-[11px] text-slate-500">GPS: ${Number(item.latitud).toFixed(4)}, ${Number(item.longitud).toFixed(4)} · ${escapeHtml(item.categoria)}</p>
      </div>
    </div>

    <!-- Reporte inicial ciudadano -->
    <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-2.5">
      <p class="font-bold text-slate-700 uppercase text-[11px] tracking-wider flex items-center gap-1.5">
        <i class="ph ph-chat-text text-muni-emerald text-base"></i> Reporte Inicial Ciudadano
      </p>
      <div class="flex items-start gap-3">
        ${renderizarMiniaturaEvidencia(item.foto_inicial_url, `Foto inicial ${item.codigo_seguimiento}`, 'w-16 h-16')}
        <p class="text-slate-600 italic leading-relaxed text-xs sm:text-sm">"${escapeHtml(item.descripcion)}"</p>
      </div>
    </div>

    <!-- Botones de acción en terreno -->
    ${(esAsignada || esEnReparacion) ? `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button type="button" onclick="iniciarReparacionCuadrilla(${item.id_incidencia})" ${esAsignada ? '' : 'disabled'} class="py-3 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition ${esAsignada ? 'bg-muni-navy hover:bg-muni-navyLight text-white shadow' : 'bg-sky-50 text-sky-800 border border-sky-200 cursor-default'}">
          <i class="ph ph-wrench text-lg"></i>
          <span>${esAsignada ? 'Iniciar Reparación' : 'En Reparación ✓'}</span>
        </button>
        <button type="button" onclick="enfocarBloqueValidacion()" ${esEnReparacion ? '' : 'disabled'} class="py-3 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition ${esEnReparacion ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow' : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'}">
          <i class="ph ph-check-square text-lg"></i>
          <span>Listo para Validar</span>
        </button>
      </div>

      <!-- Bloque verde: Fotografía obligatoria del "Después" -->
      <div id="bloque-validacion-cuadrilla" class="p-4 sm:p-5 rounded-2xl bg-emerald-50/90 border-2 ${esEnReparacion ? 'border-emerald-300' : 'border-emerald-200/70 opacity-75'} space-y-3.5 shadow-sm">
        <div class="flex items-center justify-between gap-2">
          <label class="font-bold text-emerald-950 uppercase text-xs flex items-center gap-1.5">
            <i class="ph ph-camera text-emerald-700 text-base"></i> Fotografía Obligatoria del "Después" *
          </label>
          <span id="badge-foto-cuadrilla" class="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800">Pendiente</span>
        </div>

        <label class="block cursor-pointer bg-white border-2 border-dashed border-emerald-400 hover:border-emerald-600 rounded-xl p-3.5 transition">
          <input type="file" id="input-foto-cierre-file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" capture="environment" onchange="manejarFotoCuadrilla(this)" class="hidden">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center text-xl shrink-0">
              <i class="ph ph-camera-plus"></i>
            </div>
            <div class="min-w-0 flex-1">
              <p id="nombre-foto-cuadrilla" class="font-bold text-slate-800 truncate">Tomar o subir foto del trabajo finalizado (.jpg / .png)</p>
              <p class="text-[11px] text-slate-500">Evidencia obligatoria para validación de Coordinación</p>
            </div>
          </div>
        </label>

        <div id="preview-foto-cuadrilla-wrap" class="hidden">
          <img id="preview-foto-cuadrilla-img" src="" alt="Vista previa foto final" class="w-full max-h-56 object-cover rounded-xl border border-emerald-300">
        </div>

        <div id="alerta-cierre-cuadrilla" class="hidden p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs"></div>

        <div>
          <label for="comentario-cuadrilla-input" class="font-bold text-emerald-950 block mb-1.5 uppercase text-[11px]">Comentario Técnico de la Cuadrilla *</label>
          <textarea id="comentario-cuadrilla-input" rows="3" placeholder="Describe las reparaciones ejecutadas, materiales utilizados y estado final del sector..." class="w-full bg-white border border-emerald-300 rounded-xl p-3 text-xs sm:text-sm focus:ring-2 focus:ring-muni-emerald focus:outline-none">${escapeHtml(comentarioExistente)}</textarea>
        </div>

        <button type="button" id="btn-enviar-validacion" onclick="enviarAValidacionCuadrilla(${item.id_incidencia})" class="w-full bg-muni-emerald hover:bg-muni-emeraldDark text-white font-bold py-3.5 rounded-xl shadow-md transition flex items-center justify-center gap-2 text-xs sm:text-sm disabled:opacity-60">
          <i class="ph ph-paper-plane-tilt text-lg"></i>
          <span>Enviar a validación</span>
        </button>
      </div>
    ` : ''}

    ${esPendienteValidacion ? `
      <div class="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 space-y-2.5 text-indigo-950">
        <p class="font-bold flex items-center gap-1.5 text-sm"><i class="ph ph-hourglass-high text-indigo-600 text-lg"></i> Enviada a Validación del Coordinador</p>
        <p class="text-slate-700">${escapeHtml(comentarioExistente || 'Evidencia enviada correctamente.')}</p>
        ${fotoFinalExistente ? renderizarMiniaturaEvidencia(fotoFinalExistente, `Foto enviada ${item.codigo_seguimiento}`, 'w-full max-h-56') : ''}
      </div>
    ` : ''}

    ${esCerrada ? `
      <div class="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5 text-emerald-950">
        <p class="font-bold flex items-center gap-1.5 text-sm"><i class="ph ph-check-circle text-emerald-600 text-lg"></i> Orden Cerrada y Validada</p>
        <p class="text-slate-700">${escapeHtml(comentarioExistente || 'Trabajo validado por Coordinación de Obras.')}</p>
        ${fotoFinalExistente ? renderizarMiniaturaEvidencia(fotoFinalExistente, `Foto cierre ${item.codigo_seguimiento}`, 'w-full max-h-56') : ''}
      </div>
    ` : ''}
  `;
}

function enfocarBloqueValidacion() {
  const bloque = document.getElementById('bloque-validacion-cuadrilla');
  if (bloque) {
    bloque.scrollIntoView({ behavior: 'smooth', block: 'center' });
    bloque.classList.add('ring-2', 'ring-muni-emerald');
    setTimeout(() => bloque.classList.remove('ring-2', 'ring-muni-emerald'), 1500);
  }
}

function manejarFotoCuadrilla(input) {
  const file = input.files?.[0] || null;
  const badge = document.getElementById('badge-foto-cuadrilla');
  const nombre = document.getElementById('nombre-foto-cuadrilla');
  const alerta = document.getElementById('alerta-cierre-cuadrilla');
  const previewWrap = document.getElementById('preview-foto-cuadrilla-wrap');
  const previewImg = document.getElementById('preview-foto-cuadrilla-img');

  if (!file) {
    archivoCuadrillaSeleccionado = null;
    badge.textContent = 'Pendiente';
    badge.className = 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800';
    nombre.textContent = 'Tomar o subir foto del trabajo finalizado (.jpg / .png)';
    previewWrap.classList.add('hidden');
    return;
  }

  if (!esImagenArchivoValida(file)) {
    archivoCuadrillaSeleccionado = null;
    input.value = '';
    badge.textContent = '✕ Formato inválido';
    badge.className = 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-rose-200 text-rose-900';
    alerta.textContent = 'Solo se admiten fotografías en formato .jpg o .png.';
    alerta.classList.remove('hidden');
    previewWrap.classList.add('hidden');
    return;
  }

  archivoCuadrillaSeleccionado = file;
  badge.textContent = '✓ Imagen lista';
  badge.className = 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-200 text-emerald-900';
  nombre.textContent = file.name;
  alerta.classList.add('hidden');
  previewImg.src = URL.createObjectURL(file);
  previewWrap.classList.remove('hidden');
}

async function iniciarReparacionCuadrilla(id) {
  try {
    const actualizada = await apiFetch(`/incidencias/${id}/iniciar-reparacion`, {
      method: 'PATCH'
    });
    ordenCuadrillaActivaId = id;
    await cargarBandejaOperativa(false);
    notificarToast(`${actualizada.codigo_seguimiento} ahora está En reparación`);
  } catch (err) {
    notificarToast(err.message || 'No se pudo iniciar la reparación', true);
  }
}

async function enviarAValidacionCuadrilla(id) {
  const alerta = document.getElementById('alerta-cierre-cuadrilla');
  const comentario = document.getElementById('comentario-cuadrilla-input')?.value.trim() || '';
  const btn = document.getElementById('btn-enviar-validacion');

  alerta.classList.add('hidden');

  if (!archivoCuadrillaSeleccionado || !esImagenArchivoValida(archivoCuadrillaSeleccionado)) {
    alerta.innerHTML = '<strong>Evidencia requerida:</strong> Adjunta obligatoriamente la fotografía del "Después" (.jpg o .png).';
    alerta.classList.remove('hidden');
    notificarToast('Adjunta la fotografía final obligatoria antes de enviar a validación', true);
    return;
  }
  if (comentario.length < 10) {
    alerta.innerHTML = '<strong>Comentario técnico requerido:</strong> Describe el trabajo realizado (mínimo 10 caracteres).';
    alerta.classList.remove('hidden');
    return;
  }

  const formData = new FormData();
  formData.append('foto_final', archivoCuadrillaSeleccionado);
  formData.append('comentario_cierre', comentario);

  btn.disabled = true;
  try {
    const actualizada = await apiFetch(`/incidencias/${id}/enviar-validacion`, {
      method: 'PATCH',
      body: formData
    });
    ordenCuadrillaActivaId = id;
    await cargarBandejaOperativa(false);
    notificarToast(`${actualizada.codigo_seguimiento} enviada a validación del Coordinador`);
  } catch (err) {
    alerta.textContent = err.message || 'No se pudo enviar la orden a validación.';
    alerta.classList.remove('hidden');
    notificarToast(err.message || 'Error al enviar a validación', true);
  } finally {
    btn.disabled = false;
  }
}
