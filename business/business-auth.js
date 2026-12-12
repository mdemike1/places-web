// business-auth.js — Yumlist Business Panel shared utilities
// Requires @supabase/supabase-js (UMD) loaded before this script

const SUPABASE_URL = 'https://klkksarpfcohfqirxwoe.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imtsa2tzYXJwZmNvaGZxaXJ4d29lIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQwNDMwMTUsImV4cCI6MjA4OTYxOTAxNX0.ep8NgjugAIAW07qRdlM4A2ScHEHteDBaRQMOmGKPTtE';

// ⚠️  Cambia esto por tu email personal — solo tú podrás acceder a /business/admin
const ADMIN_EMAIL = 'admin@yumlist.app';

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ── Auth ──────────────────────────────────────────────────────────────────────

// ── Errores de carga y sesión caducada ────────────────────────────────────────
// Antes, si una consulta fallaba (sin red, error del servidor, sesión caducada a
// mitad de uso), cada página ignoraba el `error` y pintaba "0 menciones" o "—"
// como si fueran datos reales. Ahora:
//   - sesión caducada (401 / JWT expired) → al login con "Tu sesión ha caducado";
//   - cualquier otro fallo → tarjeta "No hemos podido cargar…" con "Reintentar".
// Cada página envuelve su init en ejecutarPagina() y pasa sus consultas por
// datosOError(); nunca se pinta un cero que no venga de la base de datos.

const AUTH_STORAGE_KEY = 'sb-klkksarpfcohfqirxwoe-auth-token';
let cerrandoSesion = false;

class ErrorDeCarga extends Error {
  constructor(que, causa) {
    super(`No se pudo cargar: ${que}`);
    this.name = 'ErrorDeCarga';
    this.causa = causa;
  }
}

class SesionCaducada extends Error {
  constructor() { super('Sesión caducada'); this.name = 'SesionCaducada'; }
}

function esSesionCaducada(error, status) {
  if (status === 401) return true;
  const msg = String(error?.message ?? '').toLowerCase();
  return error?.code === 'PGRST301' || error?.code === 'PGRST303'
    || msg.includes('jwt expired') || msg.includes('invalid jwt') || msg.includes('auth session missing');
}

// Se cierra la sesión local antes de ir al login: si no, el login encontraría la
// sesión guardada (que ya no vale), mandaría de vuelta al panel y se haría un bucle.
let yendoAlLogin = false;
async function irAlLoginCaducada() {
  if (yendoAlLogin) return;
  yendoAlLogin = true;
  cerrandoSesion = true;
  olvidarEstadoOnboarding();
  try { await sb.auth.signOut({ scope: 'local' }); } catch (_) {}
  window.location.replace('/business/login?motivo=caducada');
}

/**
 * Devuelve res.data o lanza: SesionCaducada (y redirige al login) o ErrorDeCarga.
 * `res` es la respuesta de una consulta de supabase-js ({ data, error, status, count }).
 */
function datosOError(res, que) {
  if (!res || !res.error) return res ? res.data : null;
  if (esSesionCaducada(res.error, res.status)) {
    irAlLoginCaducada();
    throw new SesionCaducada();
  }
  console.error(`[panel] ${que}:`, res.error.message ?? res.error);
  throw new ErrorDeCarga(que, res.error);
}

function pintarErrorDeCarga(contenedor) {
  if (!contenedor) return;
  contenedor.innerHTML = `
    <div class="load-error" role="alert">
      <div class="load-error-title">No hemos podido cargar esta página</div>
      <p class="load-error-body">Puede ser la conexión o un fallo nuestro. Tus datos están bien: vuelve a intentarlo en un momento.</p>
      <div class="load-error-actions">
        <button type="button" class="btn-primary" style="width:auto;padding:12px 28px;margin-top:0" onclick="location.reload()">Reintentar</button>
        <a href="mailto:hola@yumlist.app" class="auth-link">Si sigue pasando, escríbenos</a>
      </div>
    </div>`;
}

/** Ejecuta el init de una página: cualquier error de carga se enseña, nunca se tapa. */
async function ejecutarPagina(init, contenedorId) {
  try {
    await init();
  } catch (e) {
    if (e instanceof SesionCaducada) return;            // ya va camino del login
    console.error('[panel]', e);
    pintarErrorDeCarga(document.getElementById(contenedorId || 'content'));
  }
}

async function requireAuth() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    // Había una sesión guardada y ya no vale (caducó y no se pudo renovar): se dice.
    let habiaSesion = false;
    try { habiaSesion = !!localStorage.getItem(AUTH_STORAGE_KEY); } catch (_) {}
    window.location.replace(habiaSesion ? '/business/login?motivo=caducada' : '/business/login');
    return null;
  }
  return session;
}

// Si la sesión se cierra sola con la página abierta (caduca y no se puede renovar),
// no se deja la página a medias: al login con el motivo. doSignOut() marca
// cerrandoSesion para que el "Cerrar sesión" voluntario no diga que ha caducado.
if (typeof sb !== 'undefined' && sb.auth && sb.auth.onAuthStateChange) {
  sb.auth.onAuthStateChange(event => {
    if (event === 'SIGNED_OUT') olvidarEstadoOnboarding();
    if (event !== 'SIGNED_OUT' || cerrandoSesion) return;
    const p = location.pathname;
    if (p.startsWith('/business/') && !/\/business\/(login|registro|ayuda)/.test(p)) irAlLoginCaducada();
  });
}

// Shared by requireAdmin() and by the login/registro redirect logic, which
// need to know "is this account an admin" before deciding where to send it.
async function isAdminUser(userId) {
  const { data } = await sb
    .from('admin_users')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  return !!data;
}

async function requireAdmin() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { window.location.replace('/business/login'); return null; }

  const admin = await isAdminUser(session.user.id);

  if (!admin) {
    // Authenticated but not an admin — show denial screen instead of redirecting to login
    document.body.innerHTML = `
      <div style="min-height:100vh;display:flex;flex-direction:column;align-items:center;
        justify-content:center;background:#0e0d0c;font-family:'DM Sans',sans-serif;
        gap:16px;text-align:center;padding:32px">
        <div style="font-size:40px;color:rgba(245,240,232,0.12)">⊘</div>
        <h1 style="color:#F5F0E8;font-size:20px;font-weight:500;margin:0">Acceso denegado</h1>
        <p style="color:rgba(245,240,232,0.45);font-size:14px;margin:0;max-width:320px;line-height:1.6">
          Tu cuenta no tiene permisos de administración de Yumlist.
        </p>
        <button onclick="doSignOut()"
          style="margin-top:8px;background:rgba(245,240,232,0.06);color:#F5F0E8;
            border:0.5px solid rgba(245,240,232,0.18);border-radius:8px;
            padding:10px 22px;font-size:14px;cursor:pointer;font-family:'DM Sans',sans-serif;
            transition:background .2s"
          onmouseover="this.style.background='rgba(245,240,232,0.12)'"
          onmouseout="this.style.background='rgba(245,240,232,0.06)'">
          Cerrar sesión
        </button>
      </div>`;
    return null;
  }

  return session;
}

async function getBusinessAccount(userId) {
  const { data, error } = await sb
    .from('business_accounts')
    .select('*')
    .eq('id', userId)
    .single();
  if (error && error.code !== 'PGRST116') {
    // PGRST116 = no rows found (expected for new users)
    console.warn('[business-auth] getBusinessAccount error:', error.message,
      '\n→ Comprueba que la tabla business_accounts existe y que RLS permite SELECT con auth.uid() = id');
  }
  return data ?? null;
}

// Como getBusinessAccount, pero un fallo de red o del servidor lanza ErrorDeCarga
// en vez de devolver null: si no, el panel mandaba a "completa tu registro" a un
// restaurante que sí existe solo porque la consulta había fallado.
async function getBusinessAccountOrThrow(userId) {
  const res = await sb.from('business_accounts').select('*').eq('id', userId).maybeSingle();
  return datosOError(res, 'tu restaurante') ?? null;
}

// ── Onboarding ────────────────────────────────────────────────────────────────
// Deriva en qué paso del onboarding está un negocio a partir de datos que YA
// existen — no hay ninguna columna "onboarding_step" que se pueda desincronizar.
//
// La verificación (business_verification_docs) queda FUERA de "complete" a
// propósito: no hay forma de derivar "la saltó" de "no ha llegado todavía" (saltar
// no deja ninguna fila), así que si formara parte de esta condición, quien la
// salte se quedaría entrando en el onboarding para siempre, en cada sesión, sin
// poder salir nunca del todo. Su recordatorio permanente ya vive en el badge del
// sidebar (buildSidebar), que enlaza a /business/verificacion en cualquier
// momento — no hace falta que el onboarding la fuerce dos veces.
//
// Lo mínimo para terminar es nombre, dirección y un plato. La descripción y las fotos
// NO forman parte de "complete": quien no las tiene a mano puede continuar sin ellas y
// el panel se las pide en "Lo siguiente" (antes eran obligatorias aquí y el onboarding
// le devolvía al mismo paso una y otra vez).
// ── Estado del onboarding, una vez por sesión ────────────────────────────────
// Lo único del onboarding que cuesta una consulta es "¿tiene ya algún plato?" (nombre
// y dirección vienen con la cuenta, que se lee siempre). En cuanto la respuesta es sí,
// se guarda en sessionStorage (esta pestaña) y no se vuelve a preguntar en cada
// página. Se olvida al cerrar sesión (o si caduca) y al borrar platos, secciones o
// cartas: lo único que puede devolver a alguien al onboarding.
const PREFIJO_TIENE_PLATO = 'yumlist_tiene_plato_';
function tienePlatoGuardado(businessId) {
  try { return sessionStorage.getItem(PREFIJO_TIENE_PLATO + businessId) === '1'; } catch (_) { return false; }
}
function guardarTienePlato(businessId) {
  try { sessionStorage.setItem(PREFIJO_TIENE_PLATO + businessId, '1'); } catch (_) {}
}
function olvidarEstadoOnboarding() {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(PREFIJO_TIENE_PLATO)) sessionStorage.removeItem(k);
    }
  } catch (_) {}
}

async function computeOnboardingState(account) {
  const hasLocalData = !!(account.description && account.description.trim());
  const tieneNombre    = !!(account.restaurant_name && account.restaurant_name.trim());
  const tieneDireccion = !!(account.address && account.address.trim());
  const hasPhotos    = Array.isArray(account.photos) && account.photos.length > 0;

  // OJO: esto NO se puede derivar de business_public.has_menu — esa vista solo
  // incluye negocios con status='verified', y durante el onboarding (antes de
  // que Mike apruebe) el negocio está en 'pending'. Se consulta directo a
  // business_menu_items con la sesión del propio dueño (RLS: business_id = auth.uid()),
  // que sí puede leer sus propias filas sin importar el estado de verificación.
  let hasMenuItem = tienePlatoGuardado(account.id);
  if (!hasMenuItem) {
    const itemsRes = await sb
      .from('business_menu_items')
      .select('*', { count: 'exact', head: true })
      .eq('business_id', account.id)
      .limit(1);
    datosOError(itemsRes, 'tu carta');   // un fallo aquí no es "no tienes platos"
    hasMenuItem = (itemsRes.count ?? 0) > 0;
    if (hasMenuItem) guardarTienePlato(account.id);
  }

  const complete = onboardingCompleto({ tieneNombre, tieneDireccion, hasMenuItem });

  let nextStep = null;
  if (!complete) {
    if (!tieneNombre || !tieneDireccion) {
      nextStep = 'perfil';
    } else if (account.status === 'pending' && !(await hasSubmittedVerification(account.id))) {
      nextStep = 'verificacion';
    } else {
      nextStep = 'carta';
    }
  }

  return { complete, hasLocalData, hasPhotos, hasMenuItem, nextStep };
}

// Lo mínimo para usar el panel: nombre, dirección y un plato en la carta. La
// descripción, las fotos y la verificación quedan fuera a propósito (ver
// computeOnboardingState): son tareas del panel, no un bloqueo.
function onboardingCompleto({ tieneNombre, tieneDireccion, hasMenuItem }) {
  return !!tieneNombre && !!tieneDireccion && !!hasMenuItem;
}

async function hasSubmittedVerification(businessId) {
  const res = await sb
    .from('business_verification_docs')
    .select('*', { count: 'exact', head: true })
    .eq('business_id', businessId)
    .limit(1);
  datosOError(res, 'tu verificación');
  return (res.count ?? 0) > 0;
}

// Guard for every page under /business/* except /business/admin (which uses
// requireAdmin) and the auth pages themselves (login/registro have their own
// "already logged in" checks). Redirects away and never returns a value the
// caller can render with — no session data or nav should reach the page
// unless there's a confirmed business_accounts row for it.
//
// opts.allowIncomplete: true deja pasar aunque el onboarding no esté completo —
// lo usan las páginas reutilizadas como paso de onboarding (perfil/verificacion/
// carta con ?onboarding=1) y la propia /business/onboarding, para no
// auto-redirigirse a sí mismas en bucle. Todas las demás páginas del panel lo
// llaman sin argumentos y, sin cambiar nada en ellas, empiezan a mandar a
// /business/onboarding a cualquier cuenta que no lo tenga terminado.
async function requireBusinessAccount(opts) {
  const allowIncomplete = !!(opts && opts.allowIncomplete);

  const session = await requireAuth();
  if (!session) return null; // requireAuth() already redirected to /business/login

  // An admin has no business_accounts row by design — don't bounce them into
  // the restaurant panel's "complete your registration" flow, send them to
  // their own panel instead. Las dos consultas, a la vez: no dependen una de otra.
  const [esAdmin, account] = await Promise.all([
    isAdminUser(session.user.id),
    getBusinessAccountOrThrow(session.user.id),
  ]);
  if (esAdmin) {
    window.location.replace('/business/admin');
    return null;
  }

  if (!account) {
    window.location.replace('/business/registro?motivo=sin-cuenta');
    return null;
  }

  if (!allowIncomplete) {
    const state = await computeOnboardingState(account);
    if (!state.complete) {
      window.location.replace('/business/onboarding');
      return null;
    }
  }

  return { session, account };
}

async function doSignOut() {
  cerrandoSesion = true;
  olvidarEstadoOnboarding();
  await sb.auth.signOut();
  window.location.replace('/business/login');
}

// ── Estado de verificación ────────────────────────────────────────────────────
// Aviso del panel según el estado real: rechazado (con el motivo, si lo hay),
// pendiente con documento enviado, o pendiente sin documento. Antes un rechazado
// veía "Tu cuenta está pendiente de verificación".
async function bannerVerificacion(account) {
  if (!account || account.status === 'verified') return '';
  const ultimo = datosOError(await sb
    .from('business_verification_docs')
    .select('status, admin_note, created_at')
    .eq('business_id', account.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle(), 'tu verificación');

  if (account.status === 'rejected') {
    const motivo = ultimo?.admin_note ? `<br><span style="display:block;margin-top:6px">Motivo: «${esc(ultimo.admin_note)}»</span>` : '';
    return `<div class="alert alert-error" style="margin-bottom:24px" role="status">
      <strong>No hemos podido verificar tu restaurante.</strong>${motivo}
      <span style="display:block;margin-top:8px">Puedes subir otro documento o escribirnos a
      <a href="mailto:hola@yumlist.app" class="auth-link">hola@yumlist.app</a> y lo vemos contigo.</span>
      <a href="/business/verificacion" class="auth-link" style="display:inline-block;margin-top:8px">Subir otro documento →</a>
    </div>`;
  }
  if (ultimo && ultimo.status === 'pending') {
    return `<div class="alert alert-info" style="margin-bottom:24px" role="status">
      <strong>Estamos revisando tu documento.</strong> Te avisaremos por email, normalmente en menos de 48 horas.
      Hasta entonces, tu carta y tu perfil no son públicos.
    </div>`;
  }
  return `<div class="alert alert-warning" style="margin-bottom:24px" role="status">
    <strong>Falta verificar que el restaurante es tuyo.</strong> Hasta entonces, tu carta y tu perfil no son públicos.
    <a href="/business/verificacion" class="auth-link" style="margin-left:8px">Subir documento →</a>
  </div>`;
}

// ── "Quiero ir" ───────────────────────────────────────────────────────────────
// Total de guardados de los posts que salen en la carta pública, calculado en el
// servidor por contar_quiero_ir (migración 20261208130000 en yumlist-app). No se lee
// saved_posts: su RLS solo deja ver los guardados propios y salía siempre 0.
// Devuelve null si la función no existe todavía o falla: el panel oculta la cifra.
async function contarQuieroIr(businessId) {
  try {
    const { data, error } = await sb.rpc('contar_quiero_ir', { p_business_id: businessId });
    if (error || typeof data !== 'number') return null;
    return data;
  } catch (_) {
    return null;
  }
}

// ── Geo ───────────────────────────────────────────────────────────────────────

// DUPLICADO-HAVERSINE: esta formula existe tambien en otros 4 sitios
// (places-web: admin.html, carta-publica.html; yumlist-app: lib/geo.ts,
// lib/hooks/useBusinessAccount.ts). Busca "DUPLICADO-HAVERSINE" para
// encontrarlos todos si alguna vez hay que tocar el radio de la Tierra o la formula.
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000, rad = x => x * Math.PI / 180;
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Fetch all posts within 50m of the restaurant (bounding box + Haversine filter)
// Adjust column names below to match your actual posts table schema
async function fetchRestaurantPosts(account, options = {}) {
  if (!account?.lat || !account?.lng) return [];
  const { lat, lng } = account;
  const delta = 0.0015; // ~150m bounding box pre-filter

  let q = sb
    .from('posts')
    // is_private: el panel de inicio solo cuenta los posts que salen en la carta pública
    .select('*, profiles(username, avatar_url, is_private)')
    .gte('lat', lat - delta).lte('lat', lat + delta)
    .gte('lng', lng - delta).lte('lng', lng + delta)
    .order('created_at', { ascending: false });

  if (options.limit) q = q.limit(options.limit * 6);

  // Un fallo aquí lanza (ver datosOError): "0 menciones" solo si de verdad no hay.
  const posts = datosOError(await q, 'las menciones') ?? [];

  const nearby = posts.filter(p => p.lat && p.lng && haversine(lat, lng, p.lat, p.lng) <= 50);
  return options.limit ? nearby.slice(0, options.limit) : nearby;
}

// ── Sidebar ───────────────────────────────────────────────────────────────────

function buildSidebar(account, activePage) {
  const status = account?.status || 'pending';
  const plan   = account?.plan   || 'free';

  const badgeClass = { verified: 'badge-verified', rejected: 'badge-rejected', pending: 'badge-pending' }[status] ?? 'badge-pending';
  const badgeText  = { verified: 'Verificado ✓', rejected: 'Rechazado', pending: 'Pendiente de verificación' }[status] ?? 'Pendiente';
  const planName   = planLabel(plan);

  // Not verified yet (or rejected) → the badge is the way back to
  // /business/verificacion, visible from every page in the panel, not just
  // the dashboard's banner.
  const statusBadgeInner = `<span class="badge ${badgeClass}">${badgeText}</span>`;
  const statusBadge = status === 'verified'
    ? statusBadgeInner
    : `<a href="/business/verificacion" style="text-decoration:none">${statusBadgeInner}</a>`;

  const nav = [
    { href: '/business/dashboard', label: 'Panel', tour: 'dashboard',
      icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>' },
    { href: '/business/perfil',    label: 'Mi perfil', tour: 'perfil',
      icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>' },
    { href: '/business/carta',     label: 'Carta', tour: 'carta',
      icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6h16M4 12h16M4 18h10"/></svg>' },
    { href: '/business/reviews',   label: 'Menciones', tour: 'reviews',
      icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>' },
    { href: '/business/analytics', label: 'Métricas', tour: 'analytics',
      icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>' },
    { href: '/business/planes',    label: 'Planes', tour: 'planes',
      icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>' },
  ];

  // Móvil: la barra lateral pasa a ser la barra inferior y su pie (estado, plan y
  // "Cerrar sesión") no cabe. Esta cabecera lo recoge: nombre, estado y un menú "Más".
  const shortStatus = { verified: 'Verificado', rejected: 'Rechazado', pending: 'Pendiente' }[status] ?? 'Pendiente';
  const mobileTopbar = `<header class="mobile-topbar">
    <a href="/business/dashboard" class="mobile-topbar-name">${esc(account?.restaurant_name ?? 'Tu restaurante')}</a>
    ${status === 'verified'
      ? `<span class="badge ${badgeClass}">${shortStatus}</span>`
      : `<a href="/business/verificacion" class="badge ${badgeClass}" style="text-decoration:none">${shortStatus}</a>`}
    <details class="mobile-more">
      <summary aria-label="Más opciones">Más</summary>
      <div class="mobile-more-menu">
        ${status !== 'verified' ? `<a href="/business/verificacion">${status === 'rejected' ? 'Verificación: ver el motivo' : 'Verificación'}</a>` : ''}
        <a href="/business/ayuda">Preguntas frecuentes</a>
        <a href="mailto:hola@yumlist.app">Escríbenos</a>
        <button type="button" onclick="doSignOut()">Cerrar sesión</button>
      </div>
    </details>
  </header>`;

  return `${mobileTopbar}<aside class="sidebar">
    <div class="sidebar-logo">
      <a href="/business/dashboard" style="text-decoration:none">
        <svg width="98" viewBox="0 0 120 36" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="11" cy="18" r="10" fill="#C4622D"/>
          <circle cx="19" cy="18" r="10" fill="#F5F0E8" fill-opacity="0.1" stroke="#F5F0E8" stroke-width="0.8"/>
          <text x="34" y="24" font-family="'Cormorant Garamond',Georgia,serif" font-size="22" font-weight="300" letter-spacing="-1" fill="#F5F0E8">yumlist</text>
        </svg>
      </a>
    </div>
    <div class="sidebar-restaurant">${esc(account?.restaurant_name ?? '—')}</div>
    <div class="sidebar-status">
      ${statusBadge}
      <span class="badge badge-plan">${planName}</span>
    </div>
    <nav class="sidebar-nav">
      ${nav.map(n => `<a href="${n.href}" class="sidebar-link${activePage === n.href ? ' active' : ''}" data-tour="${n.tour}">${n.icon} ${n.label}</a>`).join('')}
    </nav>
    <div class="sidebar-footer">
      <a href="/business/ayuda" class="btn-signout" style="text-decoration:none">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M9.5 9a2.5 2.5 0 0 1 4.6-1.4c.5.7.5 1.7-.2 2.3l-.9.8a2 2 0 0 0-.7 1.5"/><circle cx="12" cy="17" r=".6" fill="currentColor" stroke="none"/></svg>
        Preguntas frecuentes
      </a>
      <button class="btn-signout" onclick="doSignOut()">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
        Cerrar sesión
      </button>
    </div>
  </aside>`;
}

// Si una consulta falla dentro de una acción (crear una carta, mover un plato…) y
// nadie la recoge, se avisa en vez de dejar la pantalla con datos a medias.
if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', e => {
    if (e.reason instanceof SesionCaducada) { e.preventDefault(); return; }
    if (e.reason instanceof ErrorDeCarga) {
      e.preventDefault();
      avisar('No hemos podido cargar los datos. Recarga la página y vuelve a intentarlo.', 'error');
    }
  });
}

// El menú "Más" de la cabecera móvil se cierra al tocar fuera.
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    document.querySelectorAll('details.mobile-more[open]').forEach(d => {
      if (!d.contains(e.target)) d.removeAttribute('open');
    });
  });
}

// ── Planes ────────────────────────────────────────────────────────────────────
// Fuente única del nombre visible de cada plan. Las claves (free/pro/premium)
// son los valores de business_accounts.plan y NO se traducen; solo el valor.
// Antes esto estaba copiado en tres sitios y ya había divergido: el sidebar
// decía "Free" mientras planes.html decía "Gratis" para el mismo plan.
const PLAN_LABELS = { free: 'Gratis', pro: 'Pro', premium: 'Premium' };

function planLabel(plan) {
  return PLAN_LABELS[plan] ?? PLAN_LABELS.free;
}

// ── Errores ───────────────────────────────────────────────────────────────────
// Supabase (auth, PostgREST y storage) devuelve siempre en inglés, y esos
// mensajes acababan pintados tal cual delante del hostelero: "new row violates
// row-level security policy" no le dice nada a nadie.
//
// Se empareja por subcadena y no por igualdad porque Supabase interpola datos
// en muchos mensajes ("...unique constraint \"business_accounts_email_key\"").
// El orden importa: la primera coincidencia gana, así que lo específico va
// antes que lo genérico.
const ERRORES_SUPABASE = [
  // Auth
  ['invalid login credentials',        'Email o contraseña incorrectos.'],
  ['email not confirmed',              'Todavía no has confirmado tu email. Revisa tu correo y pulsa el enlace que te enviamos.'],
  ['user already registered',          'Ya existe una cuenta con ese email. Prueba a entrar o a recuperar la contraseña.'],
  ['already been registered',          'Ya existe una cuenta con ese email. Prueba a entrar o a recuperar la contraseña.'],
  ['password should be at least',      'La contraseña es demasiado corta: necesita al menos 8 caracteres.'],
  ['new password should be different', 'La contraseña nueva tiene que ser distinta de la anterior.'],
  ['unable to validate email address', 'El email no tiene un formato válido.'],
  ['for security purposes',            'Has hecho demasiados intentos seguidos. Espera un minuto y vuelve a probar.'],
  ['rate limit',                       'Has hecho demasiados intentos seguidos. Espera un minuto y vuelve a probar.'],
  ['signups not allowed',              'Ahora mismo no se pueden crear cuentas nuevas. Escríbenos a hola@yumlist.app.'],
  ['token has expired or is invalid',  'Este enlace ha caducado o ya se ha usado. Solicita uno nuevo.'],
  ['jwt expired',                      'Tu sesión ha caducado. Vuelve a entrar.'],
  ['auth session missing',             'Tu sesión ha caducado. Vuelve a entrar.'],

  // PostgREST / Postgres
  // Trigger protect_business_fields: identidad de un restaurante verificado (ver identidad-negocio.js)
  ['verified_identity_locked',         'Tu restaurante está verificado: para cambiar el nombre o la dirección, escríbenos a hola@yumlist.app.'],
  ['row-level security',              'No tienes permiso para guardar estos datos. Si crees que es un error, escríbenos a hola@yumlist.app.'],
  ['duplicate key value',              'Ya existe un registro con esos datos.'],
  ['violates check constraint',        'Alguno de los datos no es válido. Revisa el formulario y vuelve a intentarlo.'],
  ['violates foreign key',             'No hemos podido guardar: falta un dato relacionado. Recarga la página y vuelve a intentarlo.'],
  ['value too long',                   'Uno de los campos es demasiado largo. Acórtalo y vuelve a intentarlo.'],
  ['not-null constraint',              'Falta rellenar un campo obligatorio.'],

  // Storage
  ['exceeded the maximum allowed size', 'El archivo es demasiado grande.'],
  ['mime type',                         'Ese formato de archivo no está admitido.'],
  ['bucket not found',                  'No hemos podido guardar el archivo. Inténtalo de nuevo en un momento.'],

  // Red
  ['failed to fetch',                  'No hemos podido conectar. Revisa tu conexión y vuelve a intentarlo.'],
  ['networkerror',                     'No hemos podido conectar. Revisa tu conexión y vuelve a intentarlo.'],
  ['load failed',                      'No hemos podido conectar. Revisa tu conexión y vuelve a intentarlo.'],
];

// Traduce un error de Supabase a un mensaje en español para el usuario.
// `generico` es lo que se muestra cuando no reconocemos el error — nunca se
// devuelve el texto original en inglés. El mensaje real va a la consola, que
// es donde sirve para depurar.
function traducirError(error, generico) {
  const bruto = typeof error === 'string' ? error : (error?.message ?? '');
  if (bruto) console.error('[supabase]', bruto);

  const aguja = bruto.toLowerCase();
  for (const [patron, mensaje] of ERRORES_SUPABASE) {
    if (aguja.includes(patron)) return mensaje;
  }
  return generico ?? 'Algo ha fallado. Inténtalo de nuevo en un momento.';
}

// ── Barra de guardar (ui-savebar) ─────────────────────────────────────────────
// Marca la página para que el "?" de la guía suba por encima de la barra en el móvil,
// y mantiene su alto en --savebar-h: con un mensaje de error la barra crece.
function vigilarBarraGuardar(barra) {
  if (!barra) return;
  document.body.classList.add('has-savebar');
  const medir = () => document.body.style.setProperty('--savebar-h', barra.offsetHeight + 'px');
  medir();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(medir).observe(barra);
}

// Mensaje junto al botón de guardar. Los errores se quedan hasta el siguiente intento;
// "Guardado" se va solo a los 4 s. El texto se escapa aquí: nunca se pasa HTML.
function mensajeGuardar(el, texto, tipo) {
  if (!el) return;
  clearTimeout(el._temporizador);
  el.className = 'ui-msg' + (tipo ? ` ui-msg-${tipo}` : '');
  el.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
  el.innerHTML = Array.isArray(texto) ? texto.map(esc).join('<br>') : esc(texto || '');
  if (tipo === 'ok') el._temporizador = setTimeout(() => { el.textContent = ''; }, 4000);
}

// ── Avisos y diálogos en la página (A23) ──────────────────────────────────────
// En lugar de alert/confirm/prompt del navegador: un aviso pequeño para lo que solo
// informa, y un diálogo propio (con <dialog>, accesible y con Escape) para confirmar.
// Todo el texto se escapa aquí: nunca se pasa HTML.

// Aviso que se va solo. Los de error duran más y se pueden cerrar.
function avisar(texto, tipo) {
  if (typeof document === 'undefined') return null;
  let zona = document.getElementById('ui-toasts');
  if (!zona) {
    zona = document.createElement('div');
    zona.id = 'ui-toasts';
    zona.className = 'ui-toasts';
    document.body.appendChild(zona);
  }
  const el = document.createElement('div');
  el.className = 'ui-toast' + (tipo ? ` ui-toast-${tipo}` : '');
  el.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
  el.innerHTML = `<span>${esc(texto)}</span>` +
    (tipo === 'error' ? '<button type="button" class="ui-toast-x" aria-label="Cerrar aviso">×</button>' : '');
  el.querySelector('.ui-toast-x')?.addEventListener('click', () => el.remove());
  zona.appendChild(el);
  setTimeout(() => el.remove(), tipo === 'error' ? 10000 : 3500);
  return el;
}

// Diálogo propio. Devuelve una promesa con { ok, valor }.
//   titulo, texto (texto o lista de líneas), campo: { etiqueta, valor, soloLectura },
//   aceptar / cancelar (null para no pintar ese botón), peligro: botón de borrar.
function dialogo({ titulo, texto, campo, aceptar = 'Aceptar', cancelar = 'Cancelar', peligro = false }) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.className = 'ui-dialog';
    d.setAttribute('aria-labelledby', 'ui-dialog-titulo');
    const lineas = Array.isArray(texto) ? texto : (texto ? [texto] : []);
    // El botón de aceptar va primero en el HTML (Enter en el campo lo usa) y la
    // fila se pinta al revés para que quede a la derecha.
    d.innerHTML = `
      <form method="dialog">
        <h2 class="ui-h3" id="ui-dialog-titulo">${esc(titulo)}</h2>
        ${lineas.map(l => `<p class="ui-small">${esc(l)}</p>`).join('')}
        ${campo ? `
          <label class="ui-label" for="ui-dialog-campo">${esc(campo.etiqueta || '')}</label>
          <input class="ui-input" id="ui-dialog-campo" value="${esc(campo.valor || '')}"${campo.soloLectura ? ' readonly' : ''}>` : ''}
        <div class="ui-dialog-acciones">
          ${aceptar ? `<button type="submit" value="si" class="ui-btn ${peligro ? 'ui-btn-danger' : 'ui-btn-primary'}">${esc(aceptar)}</button>` : ''}
          ${cancelar ? `<button type="submit" value="no" class="ui-btn ui-btn-quiet">${esc(cancelar)}</button>` : ''}
        </div>
      </form>`;
    document.body.appendChild(d);
    d.addEventListener('close', () => {
      const valor = d.querySelector('#ui-dialog-campo')?.value ?? null;
      const ok = d.returnValue === 'si';
      d.remove();
      resolve({ ok, valor });
    });
    d.showModal();
    const input = d.querySelector('#ui-dialog-campo');
    if (input) { input.focus(); input.select(); }
  });
}

async function confirmarEnPagina(opciones) {
  return (await dialogo(opciones)).ok;
}

// ── Duraciones ────────────────────────────────────────────────────────────────
// Por debajo de 2 minutos, en segundos ("45 s"): redondear a minutos daba "0 min"
// por debajo de 30 s y "1 min" para cualquier cosa entre 30 y 89 s (A13).
function formatoDuracion(seg) {
  if (seg == null || !isFinite(seg) || seg < 0) return '—';
  const s = Math.round(seg);
  if (s < 120) return `${s} s`;
  return `${Math.round(s / 60)} min`;
}

// ── Menús "⋯" (details.ui-menu) ───────────────────────────────────────────────
// Se cierran al tocar fuera, al elegir una opción o con Escape.
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    document.querySelectorAll('details.ui-menu[open]').forEach(d => {
      if (!d.contains(e.target) || e.target.closest('.ui-menu-list button')) d.open = false;
    });
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('details.ui-menu[open]').forEach(d => { d.open = false; d.querySelector('summary')?.focus(); });
  });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
}

function startOfMonth() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
}

// Average of array, rounded to 1 decimal
// Media para mostrar, con coma decimal ("6,9"). Solo se pinta: no se compara.
function avg(arr) {
  if (!arr.length) return '—';
  return (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1).replace('.', ',');
}

// En Node (tests) se exportan las funciones puras; en el navegador `module` no existe.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { onboardingCompleto, traducirError, esc, formatoDuracion,
    tienePlatoGuardado, guardarTienePlato, olvidarEstadoOnboarding, esSesionCaducada, datosOError, ErrorDeCarga, SesionCaducada };
}
