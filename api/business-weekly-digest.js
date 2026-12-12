// Vercel Serverless Function — resumen semanal por email para restaurantes (D10).
//
// Dos usos:
//  1. Lo llama la base de datos (pg_cron + pg_net, migración 20261212120000 en
//     yumlist-app) los lunes a las 9:00 y a las 10:00 (reintento), con
//     { semana, restaurantes: [...] } y el secreto en la cabecera x-resumen-secreto.
//     Envía cada correo por Resend (en lote) y apunta el resultado en la base de datos
//     con marcar_resumen_enviado(secreto, negocio, semana, 'enviado' | 'error'): pg_net
//     no espera la respuesta, así que es la API quien lo apunta.
//  2. ?prueba=<id>: un admin se manda a sí mismo el resumen de un restaurante. Se
//     comprueban en el servidor la sesión (Supabase Auth) y admin_users; los datos los
//     da resumen_semanal_prueba(), que vuelve a exigir admin. Va a la dirección del
//     admin, nunca a la del restaurante, y sin enlace de baja que funcione.
//
// Variables de entorno: RESEND_API_KEY (ya existe) y RESUMEN_SEMANAL_SECRETO (la misma
// que el secreto 'resumen_semanal_secreto' de Supabase Vault). Sin clave service_role.

const crypto = require('crypto');
const { FROM, EMAIL_RE, sendViaResend } = require('./_lib/email');
const { getVerifiedUser, isAdmin, SUPABASE_URL, SUPABASE_ANON_KEY } = require('./_lib/supabase');
const { correoResumen, UUID_RE } = require('./_lib/resumen');

const LOTE_MAX = 100;   // Resend /emails/batch acepta hasta 100; la base de datos manda 50

function secretoValido(recibido, esperado) {
  if (typeof recibido !== 'string' || typeof esperado !== 'string' || !esperado) return false;
  const a = Buffer.from(recibido), b = Buffer.from(esperado);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function rpc(nombre, args, token) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${nombre} (${res.status}): ${await res.text().catch(() => '')}`);
  return res.json();
}

async function enviarLote(apiKey, correos) {
  const res = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(correos),
  });
  if (!res.ok) throw new Error(`Resend batch (${res.status}): ${await res.text().catch(() => '')}`);
  return res.json();
}

async function envioDePrueba(req, res) {
  const businessId = String(req.query.prueba || '');
  if (!UUID_RE.test(businessId)) return res.status(400).json({ ok: false, error: 'invalid_request' });

  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return res.status(401).json({ ok: false, error: 'missing_token' });
  const user = await getVerifiedUser(token).catch(() => null);
  if (!user || !user.email) return res.status(401).json({ ok: false, error: 'invalid_token' });
  if (!(await isAdmin(user.id, token).catch(() => false))) return res.status(403).json({ ok: false, error: 'not_admin' });

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('business-weekly-digest: RESEND_API_KEY is not configured');
    return res.status(500).json({ ok: false, error: 'not_configured' });
  }

  const datos = await rpc('resumen_semanal_prueba', { p_business_id: businessId }, token).catch(err => {
    console.error('business-weekly-digest: resumen_semanal_prueba', err.message);
    return undefined;
  });
  if (datos === undefined) return res.status(502).json({ ok: false, error: 'data_failed' });
  if (!datos) return res.status(404).json({ ok: false, error: 'not_found' });

  const { subject, html, text } = correoResumen(datos, { prueba: true });
  try {
    await sendViaResend({ apiKey, to: user.email, subject, html, text });
    return res.status(200).json({ ok: true, sent: true, to: user.email });
  } catch (err) {
    console.error('business-weekly-digest: test send failed', err);
    return res.status(502).json({ ok: false, error: 'send_failed' });
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  }

  if (req.query && req.query.prueba) return envioDePrueba(req, res);

  const secreto = process.env.RESUMEN_SEMANAL_SECRETO;
  if (!secretoValido(req.headers['x-resumen-secreto'], secreto)) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('business-weekly-digest: RESEND_API_KEY is not configured');
    return res.status(500).json({ ok: false, error: 'not_configured' });
  }

  const body = req.body || {};
  const semana = typeof body.semana === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.semana) ? body.semana : null;
  const lista = Array.isArray(body.restaurantes) ? body.restaurantes : null;
  if (!semana || !lista || lista.length > LOTE_MAX) {
    return res.status(400).json({ ok: false, error: 'invalid_request' });
  }

  // Solo filas bien formadas; el resto se apunta como error para no reintentarlas a ciegas.
  const validos = [], invalidos = [];
  for (const r of lista) {
    if (r && UUID_RE.test(String(r.business_id)) && EMAIL_RE.test(String(r.email || '')) && r.token_baja) validos.push(r);
    else if (r && UUID_RE.test(String(r.business_id))) invalidos.push(r);
  }

  let estadoEnvio = 'enviado';
  if (validos.length) {
    const correos = validos.map(r => {
      const { subject, html, text, headers } = correoResumen(r);
      return { from: FROM, to: [r.email], subject, html, text, ...(headers ? { headers } : {}) };
    });
    try {
      await enviarLote(apiKey, correos);
    } catch (err) {
      console.error('business-weekly-digest: batch send failed', err.message);
      estadoEnvio = 'error';
    }
  }

  // Apuntar cada uno (pg_net no espera la respuesta). Un fallo al apuntar solo se registra:
  // la fila queda 'pendiente' y el reintento de las 10:00 la vuelve a mandar.
  const apuntes = [
    ...validos.map(r => [r.business_id, estadoEnvio]),
    ...invalidos.map(r => [r.business_id, 'error']),
  ];
  const resultados = await Promise.allSettled(apuntes.map(([id, estado]) =>
    rpc('marcar_resumen_enviado', { p_secreto: secreto, p_business_id: id, p_semana: semana, p_estado: estado })));
  const sinApuntar = resultados.filter(x => x.status === 'rejected');
  if (sinApuntar.length) console.error('business-weekly-digest: no se pudo apuntar', sinApuntar.length, sinApuntar[0].reason?.message);

  return res.status(200).json({
    ok: estadoEnvio === 'enviado',
    enviados: estadoEnvio === 'enviado' ? validos.length : 0,
    errores: (estadoEnvio === 'error' ? validos.length : 0) + invalidos.length,
    sin_apuntar: sinApuntar.length,
  });
};
