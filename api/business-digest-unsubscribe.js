// Vercel Serverless Function — baja del resumen semanal (D10).
//
// El enlace del correo lleva ?id=<negocio>&t=<token> (HMAC de la base de datos; no caduca).
//  - GET: una página con un botón "Darme de baja". No da de baja solo con abrirla: los
//    antivirus de correo abren los enlaces para revisarlos y darían de baja sin querer.
//  - POST: da de baja. Lo usan el botón de esa página y la baja en un clic de Gmail o
//    Apple Mail (cabeceras List-Unsubscribe / List-Unsubscribe-Post, RFC 8058).
// La comprobación del token la hace baja_resumen_semanal() en la base de datos, con la
// clave pública (anon): aquí no hay ningún secreto.

const { escapeHtml } = require('./_lib/email');
const { SUPABASE_URL, SUPABASE_ANON_KEY } = require('./_lib/supabase');
const { UUID_RE } = require('./_lib/resumen');

function pagina(titulo, cuerpo) {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(titulo)} — yumlist</title>
<link rel="stylesheet" href="/business/business.css">
<style>
  .baja { max-width: 460px; margin: 0 auto; padding: 72px 24px; }
  .baja .ui-text { margin: var(--s3) 0 var(--s5); }
</style>
</head>
<body>
<main class="baja">
  <div class="ui-eyebrow">yumlist para negocios</div>
  <h1 class="ui-h2" style="margin-top:var(--s2)">${escapeHtml(titulo)}</h1>
  ${cuerpo}
</main>
</body>
</html>`;
}

function parametros(req) {
  const q = req.query || {};
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const id = String(q.id || b.id || '');
  const t = String(q.t || b.t || '');
  return UUID_RE.test(id) && /^[0-9a-f]{64}$/i.test(t) ? { id, t } : null;
}

const NO_VALIDO = pagina('Este enlace no es válido',
  `<p class="ui-text">No hemos podido darte de baja con este enlace. Puedes desactivar el resumen en <a class="ui-link" href="/business/perfil">Mi perfil</a>, o escríbenos a <a class="ui-link" href="mailto:hola@yumlist.app">hola@yumlist.app</a>.</p>`);

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const p = parametros(req);

  if (req.method === 'GET') {
    if (!p) return res.status(400).send(NO_VALIDO);
    return res.status(200).send(pagina('¿Dejar de recibir el resumen semanal?', `
      <p class="ui-text">Es el correo de los lunes con las visitas a tu carta y las menciones de la semana. Puedes volver a activarlo cuando quieras en Mi perfil.</p>
      <form method="post" action="/api/business-digest-unsubscribe">
        <input type="hidden" name="id" value="${escapeHtml(p.id)}">
        <input type="hidden" name="t" value="${escapeHtml(p.t)}">
        <button type="submit" class="ui-btn ui-btn-primary">Darme de baja</button>
      </form>`));
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).send(NO_VALIDO);
  }
  if (!p) return res.status(400).send(NO_VALIDO);

  let ok = false;
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/baja_resumen_semanal`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_business_id: p.id, p_token: p.t }),
    });
    ok = r.ok && (await r.json()) === true;
  } catch (err) {
    console.error('business-digest-unsubscribe: rpc failed', err);
  }

  if (!ok) return res.status(400).send(NO_VALIDO);
  return res.status(200).send(pagina('Listo: ya no recibirás el resumen', `
    <p class="ui-text">Si cambias de idea, puedes volver a activarlo en <a class="ui-link" href="/business/perfil">Mi perfil</a>, en "Contacto y reservas".</p>`));
};
