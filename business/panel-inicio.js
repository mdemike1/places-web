// business/panel-inicio.js — Qué toca hacer ahora en el panel de inicio ("Lo siguiente").
//
// Una sola tarea, la más importante, en vez de una lista de avisos: lo que más
// ayuda a un restaurante nuevo es saber qué hacer después. Todo se deduce de datos
// que ya existen; la única excepción es "QR descargado", que se recuerda en este
// navegador (marcaQrDescargado, en qr-shared.js).
//
// Sin dependencias: en el navegador quedan como funciones globales y en Node se
// exportan para los tests (tests/panel-inicio.test.js).

// Menos platos que esto y la carta se considera "a medias".
const PLATOS_CARTA_COMPLETA = 5;

/**
 * estado = { status, docEnviado, tieneDescripcion, tieneFotos, tieneHorario, numPlatos, qrDescargado }
 * Devuelve { clave, titulo, texto, accion: { tipo: 'enlace'|'qr'|'copiar'|null, href?, etiqueta? } }
 */
function siguienteTarea(e) {
  const verificado = e.status === 'verified';

  if (e.status === 'rejected') {
    return { clave: 'verificacion-rechazada', titulo: 'Sube otro documento de verificación',
      texto: 'No hemos podido verificar tu restaurante con el documento anterior. Hasta que lo verifiquemos, tu carta y tu perfil no son públicos.',
      accion: { tipo: 'enlace', href: '/business/verificacion', etiqueta: 'Subir otro documento' } };
  }
  if (!verificado && !e.docEnviado) {
    return { clave: 'verificacion', titulo: 'Verifica que el restaurante es tuyo',
      texto: 'Hasta que lo verifiquemos, tu carta y tu perfil no son públicos. Basta con una foto o un PDF de un documento con el CIF o el nombre del titular.',
      accion: { tipo: 'enlace', href: '/business/verificacion', etiqueta: 'Subir documento' } };
  }
  if (!e.tieneDescripcion) {
    return { clave: 'descripcion', titulo: 'Cuenta en dos líneas qué hace especial tu restaurante',
      texto: 'Qué se come, qué ambiente hay, qué te hace distinto. Es lo primero que lee alguien que no te conoce, en tu perfil y en tu carta.',
      accion: { tipo: 'enlace', href: '/business/perfil', etiqueta: 'Escribir la descripción' } };
  }
  if (!e.tieneFotos) {
    return { clave: 'fotos', titulo: 'Sube fotos de tu local',
      texto: 'Son lo primero que ve alguien que no te conoce, en tu perfil y en tu carta. Con luz natural quedan mejor.',
      accion: { tipo: 'enlace', href: '/business/perfil#fotos', etiqueta: 'Subir fotos' } };
  }
  if (!e.tieneHorario) {
    return { clave: 'horario', titulo: 'Pon tu horario',
      texto: 'Así tus clientes ven si estás abierto antes de ir.',
      accion: { tipo: 'enlace', href: '/business/perfil', etiqueta: 'Poner el horario' } };
  }
  if ((e.numPlatos ?? 0) < PLATOS_CARTA_COMPLETA) {
    const n = e.numPlatos ?? 0;
    return { clave: 'carta', titulo: 'Completa tu carta',
      texto: `Tienes ${n} ${n === 1 ? 'plato' : 'platos'}. Añade los principales para que tus clientes vean la carta entera.`,
      accion: { tipo: 'enlace', href: '/business/carta', etiqueta: 'Añadir platos' } };
  }
  if (!verificado) {
    return { clave: 'revision', titulo: 'Estamos revisando tu documento',
      texto: 'Te avisaremos por email, normalmente en menos de 48 horas. Entonces tu carta será pública y podrás imprimir el QR para las mesas.',
      accion: { tipo: null } };
  }
  if (!e.qrDescargado) {
    return { clave: 'qr', titulo: 'Descarga tu código QR',
      texto: 'Tu carta ya está publicada. Imprímelo y ponlo en las mesas: tus clientes la abren sin descargarse nada.',
      accion: { tipo: 'qr', etiqueta: 'Descargar QR' } };
  }
  return { clave: 'listo', titulo: 'Todo listo: comparte tu carta',
    texto: 'Pon el enlace en tu Instagram, en Google o mándalo por WhatsApp. Cuantas más visitas, más datos verás aquí.',
    accion: { tipo: 'copiar', etiqueta: 'Copiar el enlace' } };
}

/** Lista "Tu restaurante, al día": [{ texto, hecho, href }] */
function listaComprobacion(e) {
  const n = e.numPlatos ?? 0;
  const verificado = e.status === 'verified';
  return [
    { texto: e.tieneDescripcion ? 'Descripción' : 'Descripción (sin escribir)', hecho: !!e.tieneDescripcion, href: '/business/perfil' },
    { texto: e.tieneFotos ? 'Fotos del local' : 'Fotos del local (sin subir)', hecho: !!e.tieneFotos, href: '/business/perfil#fotos' },
    { texto: e.tieneHorario ? 'Horario' : 'Horario (sin poner)', hecho: !!e.tieneHorario, href: '/business/perfil' },
    { texto: `Carta con ${n} ${n === 1 ? 'plato' : 'platos'}`, hecho: n >= PLATOS_CARTA_COMPLETA, href: '/business/carta' },
    { texto: verificado ? 'Verificación aprobada'
        : e.status === 'rejected' ? 'Verificación rechazada'
        : e.docEnviado ? 'Verificación en revisión' : 'Verificación pendiente',
      hecho: verificado, href: '/business/verificacion' },
    { texto: 'QR descargado para las mesas', hecho: !!e.qrDescargado, href: '/business/carta' },
  ];
}

/** "Buenos días" / "Buenas tardes" / "Buenas noches" según la hora (0-23). */
function saludo(hora) {
  if (hora >= 6 && hora < 14) return 'Buenos días';
  if (hora >= 14 && hora < 21) return 'Buenas tardes';
  return 'Buenas noches';
}

/** Primer nombre del titular, o null si no hay. */
function nombrePila(nombreCompleto) {
  const n = String(nombreCompleto ?? '').trim().split(/\s+/)[0];
  return n || null;
}

// ── Visitas a la carta: esta semana frente a la anterior ─────────────────────
// eventos: filas de carta_events con event_type 'page_view' { visitor_hash, created_at }.
// Una visita = una persona en un día: record_carta_event calcula visitor_hash con la
// fecha del día, así que un mismo hash no se repite de un día a otro.
const DIA_MS_PANEL = 24 * 60 * 60 * 1000;

function compararSemanas(eventos, ahoraMs) {
  const ahora = ahoraMs ?? Date.now();
  const actual = new Set(), anterior = new Set();
  for (const e of eventos || []) {
    const t = new Date(e.created_at).getTime();
    const hace = ahora - t;
    if (hace < 0) continue;
    if (hace < 7 * DIA_MS_PANEL) actual.add(e.visitor_hash);
    else if (hace < 14 * DIA_MS_PANEL) anterior.add(e.visitor_hash);
  }
  return { actual: actual.size, anterior: anterior.size, diferencia: actual.size - anterior.size };
}

/** "▲ 12 más que la semana anterior", "▼ 3 menos…", "Igual que…" */
function textoComparacion({ actual, anterior, diferencia }) {
  if (actual === 0 && anterior === 0) return { texto: 'Aún sin visitas', tono: null };
  if (diferencia > 0) return { texto: `▲ ${diferencia} más que la semana anterior`, tono: 'up' };
  if (diferencia < 0) return { texto: `▼ ${-diferencia} menos que la semana anterior`, tono: 'down' };
  return { texto: 'Igual que la semana anterior', tono: null };
}

// ── Platos ──────────────────────────────────────────────────────────────────
// Agrupa sin distinguir mayúsculas ni espacios de sobra, y enseña el nombre tal
// como se escribió la primera vez. Devuelve [{ nombre, veces }] de más a menos.
function contarNombres(nombres, n) {
  const mapa = new Map();
  for (const bruto of nombres) {
    const nombre = String(bruto ?? '').trim().replace(/\s+/g, ' ');
    if (!nombre) continue;
    const clave = nombre.toLocaleLowerCase('es');
    const prev = mapa.get(clave);
    if (prev) prev.veces++; else mapa.set(clave, { nombre, veces: 1 });
  }
  return [...mapa.values()].sort((a, b) => b.veces - a.veces || a.nombre.localeCompare(b.nombre, 'es')).slice(0, n ?? 3);
}

/** Platos que más se abren en la carta pública (eventos 'item_expand'). */
function platosMasAbiertos(eventos, n) {
  return contarNombres((eventos || []).filter(e => e.event_type === 'item_expand').map(e => e.metadata?.item_name), n);
}

// Los posts que ya salen en la carta pública del restaurante, con las mismas
// condiciones que la función public_restaurant_posts: restaurante verificado,
// autor con perfil no privado y los 60 más recientes (el radio de 50 m ya lo
// aplica fetchRestaurantPosts). Si el perfil no se puede leer, el post no cuenta.
const POSTS_CARTA_PUBLICA_MAX = 60;
function postsDeLaCartaPublica(posts, account) {
  if (!account || account.status !== 'verified') return [];
  return (posts || [])
    // Igual que coalesce(is_private, false) en SQL: null cuenta como público.
    .filter(p => p.profiles && 'is_private' in p.profiles && p.profiles.is_private !== true)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, POSTS_CARTA_PUBLICA_MAX);
}

/** Platos que más fotografían los clientes (posts.dish), solo de esos posts. */
function platosMasFotografiados(posts, account, n) {
  return contarNombres(postsDeLaCartaPublica(posts, account).map(p => p.dish), n);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    siguienteTarea, listaComprobacion, saludo, nombrePila, PLATOS_CARTA_COMPLETA,
    compararSemanas, textoComparacion, contarNombres, platosMasAbiertos,
    postsDeLaCartaPublica, platosMasFotografiados,
  };
}
