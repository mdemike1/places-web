// origen-shared.js — De dónde llega una visita a la carta pública (D14).
//
// Los enlaces que se comparten desde el panel llevan ?o=wa (WhatsApp), ?o=ig
// (Instagram) o ?o=link (copiar enlace), y los QR que se descargan desde ahora,
// ?o=qr. La carta pública lo guarda en la metadata del page_view. Los QR ya
// impresos no llevan nada y siguen contando como "sin origen". Cualquier otro
// valor se guarda como "otro": nunca se guarda lo que venga escrito en la URL.

const ORIGENES_VISITA = ['qr', 'wa', 'ig', 'link'];

// search: location.search ("?o=wa&…"). Devuelve 'qr' | 'wa' | 'ig' | 'link' | 'otro',
// o null si la visita no trae origen.
function origenDeVisita(search) {
  let o = null;
  try { o = new URLSearchParams(search || '').get('o'); } catch (_) { return null; }
  if (o == null || o === '') return null;
  o = o.trim().toLowerCase();
  return ORIGENES_VISITA.includes(o) ? o : 'otro';
}

// "https://yumlist.app/r/<id>" + 'wa' → "https://yumlist.app/r/<id>?o=wa"
function enlaceConOrigen(url, origen) {
  if (!ORIGENES_VISITA.includes(origen)) return url;
  return url + (url.includes('?') ? '&' : '?') + 'o=' + origen;
}

// Nombres para Métricas, en el orden en que se enseñan.
const NOMBRES_ORIGEN = { qr: 'QR de mesa', wa: 'WhatsApp', ig: 'Instagram', link: 'Enlace copiado', otro: 'Otro', sin: 'Sin origen' };

// eventos: page_view con metadata. Devuelve [[nombre, n], …] de mayor a menor,
// sin los orígenes a 0. "Sin origen" son los QR antiguos y quien escribe la dirección.
function repartoPorOrigen(eventos) {
  const n = {};
  for (const e of eventos || []) {
    if (e.event_type && e.event_type !== 'page_view') continue;
    const v = e.metadata && e.metadata.origen;
    const o = !v ? 'sin' : (ORIGENES_VISITA.includes(v) ? v : 'otro');
    n[o] = (n[o] || 0) + 1;
  }
  return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([o, c]) => [NOMBRES_ORIGEN[o], c]);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ORIGENES_VISITA, origenDeVisita, enlaceConOrigen, repartoPorOrigen };
}
