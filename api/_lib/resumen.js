// Resumen semanal para restaurantes (D10): monta cada correo a partir de los datos que
// manda la base de datos (resumen_semanal_datos, migración 20261212120000 en yumlist-app).
// Sin red ni Resend: se prueba en tests/resumen-semanal.test.js.
//
// Todo lo que viene del restaurante o de sus clientes (nombre, titular, platos) se
// escapa. Sin nombres ni fotos de usuarios: solo cifras de su propio restaurante.

const { renderEmailHtml, escapeHtml } = require('./email');

const URL_BASE = 'https://www.yumlist.app';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// "Lo siguiente" del panel (business/panel-inicio.js), con el mismo texto.
const TAREAS = {
  descripcion: { titulo: 'Cuenta en dos líneas qué hace especial tu restaurante', url: '/business/perfil' },
  fotos:       { titulo: 'Sube fotos de tu local', url: '/business/perfil#fotos' },
  horario:     { titulo: 'Pon tu horario', url: '/business/perfil' },
  carta:       { titulo: 'Completa tu carta', url: '/business/carta' },
};

const NOMBRES_ORIGEN = { qr: 'QR de mesa', wa: 'WhatsApp', ig: 'Instagram', link: 'Enlace copiado', otro: 'Otro', sin: 'Sin origen' };

function enlaceBaja(businessId, token) {
  return `${URL_BASE}/api/business-digest-unsubscribe?id=${encodeURIComponent(businessId)}&t=${encodeURIComponent(token)}`;
}

function nombrePila(titular) {
  const p = String(titular || '').trim().split(/\s+/)[0];
  return p || '';
}

// "▲14 frente a la semana anterior", "▼3 …", "igual que la semana anterior"
function comparacion(actual, anterior) {
  const d = (actual || 0) - (anterior || 0);
  if (!anterior && !actual) return '';
  if (d > 0) return `▲${d} frente a la semana anterior`;
  if (d < 0) return `▼${-d} frente a la semana anterior`;
  return 'igual que la semana anterior';
}

function nota(n) {
  return n == null ? null : Number(n).toFixed(1).replace('.', ',');
}

function listaPlatos(platos) {
  return (platos || []).filter(p => p && p.nombre).slice(0, 3);
}

// Fila de cifra para el HTML (tablas + estilos en línea: clientes de correo)
function filaCifra(valor, etiqueta, detalle) {
  return `<tr><td style="padding:10px 0;border-bottom:1px solid #2E2A26;">
    <div style="font-family:'Cormorant Garamond',Georgia,serif;font-size:30px;line-height:1;color:#F5F0E8;">${escapeHtml(String(valor))}</div>
    <div style="font-size:13px;color:#B8AFA3;margin-top:4px;">${escapeHtml(etiqueta)}${detalle ? ` · ${escapeHtml(detalle)}` : ''}</div>
  </td></tr>`;
}

function bloquePlatos(titulo, platos) {
  if (!platos.length) return { html: '', text: '' };
  return {
    html: `<p style="margin:20px 0 6px;color:#F5F0E8;font-weight:bold;">${escapeHtml(titulo)}</p>
      <ol style="margin:0;padding-left:20px;color:#B8AFA3;">${platos.map(p => `<li style="margin:2px 0;">${escapeHtml(p.nombre)} <span style="color:#8C847A;">(${p.veces})</span></li>`).join('')}</ol>`,
    text: `\n${titulo}:\n${platos.map((p, i) => `${i + 1}. ${p.nombre} (${p.veces})`).join('\n')}\n`,
  };
}

/**
 * Un correo a partir de una fila de datos.
 * r: { business_id, email, nombre, titular, es_pro, visitas, visitas_anterior, origenes,
 *      platos_abiertos, platos_fotografiados, menciones, nota_media, tarea, token_baja, tipo }
 * opciones.prueba: envío de prueba al admin (sin enlace de baja que funcione).
 * Devuelve { subject, html, text, headers }.
 */
function correoResumen(r, opciones = {}) {
  const prueba = !!opciones.prueba;
  const nombre = String(r.nombre || 'tu restaurante');
  const saludo = nombrePila(r.titular) ? `Hola, ${nombrePila(r.titular)}` : 'Hola';
  const tarea = TAREAS[r.tarea] || null;
  const baja = !prueba && r.token_baja && UUID_RE.test(String(r.business_id)) ? enlaceBaja(r.business_id, r.token_baja) : null;

  const pie = baja
    ? `Recibes este resumen porque ${escapeHtml(nombre)} está verificado en yumlist.app. <a href="${escapeHtml(baja)}" style="color:#B8AFA3;">Dejar de recibir este resumen</a>.`
    : 'Envío de prueba: el enlace de baja no funciona en las pruebas.';
  const pieTexto = baja ? `Dejar de recibir este resumen: ${baja}` : 'Envío de prueba: sin enlace de baja.';
  const headers = baja ? { 'List-Unsubscribe': `<${baja}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined;
  const asuntoPrueba = prueba ? '[Prueba] ' : '';

  // ── Recordatorio: 4 semanas sin actividad y una tarea pendiente ─────────────────
  if (r.tipo === 'recordatorio') {
    const t = tarea || { titulo: 'Revisa tu perfil y tu carta', url: '/business/dashboard' };
    const subject = `${asuntoPrueba}Un paso para que más gente vea tu carta`;
    const bodyHtml = `
      <p style="margin:0 0 16px;">${escapeHtml(saludo)}</p>
      <p style="margin:0 0 16px;">Estas últimas semanas no ha habido visitas a la carta de ${escapeHtml(nombre)}. Lo que más ayuda ahora:</p>
      <p style="margin:0 0 16px;color:#F5F0E8;font-weight:bold;">${escapeHtml(t.titulo)}</p>
      <p style="margin:0;">Y cuando lo tengas, pon el QR en las mesas y comparte el enlace de tu carta.</p>`;
    const text = `${saludo}\n\nEstas últimas semanas no ha habido visitas a la carta de ${nombre}. Lo que más ayuda ahora:\n\n${t.titulo}\n${URL_BASE}${t.url}\n\nY cuando lo tengas, pon el QR en las mesas y comparte el enlace de tu carta.\n\n— El equipo de yumlist\n\n${pieTexto}`;
    const html = renderEmailHtml({
      preheader: t.titulo, heading: 'Un paso para tu carta', bodyHtml,
      ctaLabel: 'Hacerlo ahora', ctaUrl: `${URL_BASE}${t.url}`, footerNote: pie,
    });
    return { subject, html, text, headers };
  }

  // ── Resumen ─────────────────────────────────────────────────────────────────────
  const visitas = Number(r.visitas) || 0;
  const menciones = Number(r.menciones) || 0;
  const comp = comparacion(visitas, Number(r.visitas_anterior) || 0);
  const subject = asuntoPrueba + (visitas > 0
    ? `Tu semana en yumlist: ${visitas} ${visitas === 1 ? 'visita' : 'visitas'} a tu carta${comp && !comp.startsWith('igual') ? ` (${comp.split(' ')[0]})` : ''}`
    : `Tu semana en yumlist: ${menciones} ${menciones === 1 ? 'mención nueva' : 'menciones nuevas'}`);

  const cifras = [filaCifra(visitas, visitas === 1 ? 'visita a tu carta' : 'visitas a tu carta', comp)];
  const cifrasTexto = [`${visitas} visitas a tu carta${comp ? ` (${comp})` : ''}`];
  if (menciones > 0) {
    const n = nota(r.nota_media);
    cifras.push(filaCifra(menciones, menciones === 1 ? 'mención nueva' : 'menciones nuevas', n ? `nota media ${n}` : ''));
    cifrasTexto.push(`${menciones} ${menciones === 1 ? 'mención nueva' : 'menciones nuevas'}${n ? `, nota media ${n}` : ''}`);
  }

  // De dónde llegan: solo Pro, como en Métricas.
  let origenHtml = '', origenTexto = '';
  if (r.es_pro && r.origenes && visitas > 0) {
    const partes = Object.entries(r.origenes)
      .filter(([o, n]) => NOMBRES_ORIGEN[o] && n > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([o, n]) => `${NOMBRES_ORIGEN[o]} ${n}`);
    if (partes.length) {
      origenHtml = `<p style="margin:16px 0 0;font-size:13px;color:#B8AFA3;">De dónde llegan: ${escapeHtml(partes.join(' · '))}</p>`;
      origenTexto = `\nDe dónde llegan: ${partes.join(' · ')}\n`;
    }
  }

  const abiertos = bloquePlatos('Lo que más miran en tu carta', listaPlatos(r.platos_abiertos));
  const fotos = bloquePlatos('Lo que más fotografían tus clientes', listaPlatos(r.platos_fotografiados));
  const tareaHtml = tarea
    ? `<p style="margin:24px 0 0;padding:14px 16px;border:1px solid rgba(196,98,45,.45);border-radius:10px;color:#F5F0E8;">Lo siguiente: <a href="${URL_BASE}${tarea.url}" style="color:#D9754A;">${escapeHtml(tarea.titulo)}</a></p>`
    : '';
  const tareaTexto = tarea ? `\nLo siguiente: ${tarea.titulo}\n${URL_BASE}${tarea.url}\n` : '';

  const bodyHtml = `
    <p style="margin:0 0 16px;">${escapeHtml(saludo)}</p>
    <p style="margin:0 0 8px;">Así ha ido la semana en ${escapeHtml(nombre)}:</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${cifras.join('')}</table>
    ${origenHtml}${abiertos.html}${fotos.html}${tareaHtml}`;
  const text = `${saludo}\n\nAsí ha ido la semana en ${nombre}:\n\n${cifrasTexto.join('\n')}\n${origenTexto}${abiertos.text}${fotos.text}${tareaTexto}\nVer mi panel: ${URL_BASE}/business/dashboard\n\n— El equipo de yumlist\n\n${pieTexto}`;
  const html = renderEmailHtml({
    preheader: cifrasTexto[0], heading: 'Tu semana en yumlist', bodyHtml,
    ctaLabel: 'Ver mi panel', ctaUrl: `${URL_BASE}/business/dashboard`, footerNote: pie,
  });
  return { subject, html, text, headers };
}

module.exports = { correoResumen, enlaceBaja, comparacion, URL_BASE, UUID_RE, TAREAS };
