// Resumen semanal (D10): el correo, el endpoint que llama la base de datos y la baja.
// fetch simulado: no sale nada a la red.
const test = require('node:test');
const assert = require('node:assert/strict');
const { correoResumen } = require('../api/_lib/resumen.js');

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'a'.repeat(64);
const base = (extra) => ({
  business_id: ID_A, email: 'casa@ejemplo.com', nombre: 'Casa Marieta', titular: 'Ana García', es_pro: false,
  visitas: 35, visitas_anterior: 21, origenes: { qr: 20, wa: 10, sin: 5 }, menciones: 2, nota_media: 7.95,
  platos_abiertos: [{ nombre: 'Croquetas', veces: 9 }], platos_fotografiados: [{ nombre: 'Arroz negro', veces: 2 }],
  tarea: 'horario', token_baja: TOKEN, tipo: 'resumen', ...extra,
});

// ── El correo ─────────────────────────────────────────────────────────────────────
test('resumen: asunto, cifras, platos, tarea y baja', () => {
  const c = correoResumen(base());
  assert.equal(c.subject, 'Tu semana en yumlist: 35 visitas a tu carta (▲14)');
  assert.match(c.text, /Hola, Ana/);
  assert.match(c.text, /35 visitas a tu carta \(▲14 frente a la semana anterior\)/);
  assert.match(c.text, /2 menciones nuevas, nota media 8,0/);
  assert.match(c.text, /1\. Croquetas \(9\)/);
  assert.match(c.text, /Lo siguiente: Pon tu horario/);
  assert.equal(c.headers['List-Unsubscribe'], `<https://www.yumlist.app/api/business-digest-unsubscribe?id=${ID_A}&t=${TOKEN}>`);
  assert.equal(c.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.match(c.html, /Dejar de recibir este resumen/);
});

test('de dónde llegan: solo Pro', () => {
  assert.doesNotMatch(correoResumen(base()).text, /De dónde llegan/);
  assert.match(correoResumen(base({ es_pro: true })).text, /De dónde llegan: QR de mesa 20 · WhatsApp 10 · Sin origen 5/);
});

test('todo lo del restaurante y de los clientes se escapa', () => {
  const c = correoResumen(base({ nombre: '<script>x</script>', titular: '<b>', platos_abiertos: [{ nombre: '<img src=x onerror=y>', veces: 1 }] }));
  assert.doesNotMatch(c.html, /<script>|<img src=x/);
  assert.match(c.html, /&lt;script&gt;/);
});

test('sin visitas pero con menciones: el asunto habla de menciones', () => {
  assert.equal(correoResumen(base({ visitas: 0, visitas_anterior: 0 })).subject, 'Tu semana en yumlist: 2 menciones nuevas');
});

test('recordatorio: corto, con la tarea', () => {
  const c = correoResumen(base({ tipo: 'recordatorio', visitas: 0, menciones: 0, tarea: 'fotos' }));
  assert.equal(c.subject, 'Un paso para que más gente vea tu carta');
  assert.match(c.text, /Sube fotos de tu local\nhttps:\/\/www\.yumlist\.app\/business\/perfil#fotos/);
  assert.ok(c.headers['List-Unsubscribe']);
});

test('prueba: sin enlace de baja que funcione', () => {
  const c = correoResumen(base({ token_baja: undefined, email: undefined }), { prueba: true });
  assert.ok(c.subject.startsWith('[Prueba] '));
  assert.equal(c.headers, undefined);
  assert.doesNotMatch(c.html, /business-digest-unsubscribe/);
});

// ── Endpoints con fetch simulado ─────────────────────────────────────────────────
function respuesta() {
  return {
    code: 200, body: null, headers: {},
    status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; },
    send(b) { this.body = b; return this; }, setHeader(k, v) { this.headers[k] = v; },
  };
}
function simularFetch(responder) {
  const llamadas = [];
  global.fetch = async (url, opts = {}) => {
    const body = opts.body && typeof opts.body === 'string' ? JSON.parse(opts.body) : undefined;
    llamadas.push({ url, body, headers: opts.headers || {} });
    const r = responder(url, body, opts) ?? { ok: true, json: true };
    return { ok: r.ok, status: r.ok ? 200 : 500, json: async () => r.json, text: async () => '' };
  };
  return llamadas;
}

test('resumen semanal: secreto malo → 401 y no envía nada', async () => {
  process.env.RESUMEN_SEMANAL_SECRETO = 's3cr3t'; process.env.RESEND_API_KEY = 're_x';
  const handler = require('../api/business-weekly-digest.js');
  const llamadas = simularFetch(() => ({ ok: true, json: {} }));
  const res = respuesta();
  await handler({ method: 'POST', query: {}, headers: { 'x-resumen-secreto': 'malo' }, body: { semana: '2026-12-14', restaurantes: [base()] } }, res);
  assert.equal(res.code, 401);
  assert.equal(llamadas.length, 0);
});

test('resumen semanal: envía el lote y apunta cada uno como enviado', async () => {
  const handler = require('../api/business-weekly-digest.js');
  const llamadas = simularFetch(url => (url.includes('resend') ? { ok: true, json: { data: [{ id: '1' }, { id: '2' }] } } : { ok: true, json: true }));
  const res = respuesta();
  await handler({ method: 'POST', query: {}, headers: { 'x-resumen-secreto': 's3cr3t' },
    body: { semana: '2026-12-14', restaurantes: [base(), base({ business_id: ID_B, email: 'b@ejemplo.com', nombre: 'Bar B' })] } }, res);
  const lote = llamadas.find(l => l.url === 'https://api.resend.com/emails/batch');
  assert.equal(lote.body.length, 2);
  assert.deepEqual(lote.body.map(c => c.to[0]), ['casa@ejemplo.com', 'b@ejemplo.com']);
  assert.ok(lote.body[0].headers['List-Unsubscribe']);
  const marcas = llamadas.filter(l => l.url.endsWith('/rpc/marcar_resumen_enviado'));
  assert.deepEqual(marcas.map(m => [m.body.p_business_id, m.body.p_estado, m.body.p_semana, m.body.p_secreto]),
    [[ID_A, 'enviado', '2026-12-14', 's3cr3t'], [ID_B, 'enviado', '2026-12-14', 's3cr3t']]);
  assert.deepEqual(res.body, { ok: true, enviados: 2, errores: 0, sin_apuntar: 0 });
});

test('resumen semanal: si Resend falla, se apuntan como error', async () => {
  const handler = require('../api/business-weekly-digest.js');
  const llamadas = simularFetch(url => (url.includes('resend') ? { ok: false } : { ok: true, json: true }));
  const res = respuesta();
  await handler({ method: 'POST', query: {}, headers: { 'x-resumen-secreto': 's3cr3t' }, body: { semana: '2026-12-14', restaurantes: [base()] } }, res);
  assert.deepEqual(llamadas.filter(l => l.url.endsWith('/rpc/marcar_resumen_enviado')).map(m => m.body.p_estado), ['error']);
  assert.equal(res.body.ok, false);
});

test('envío de prueba: sin sesión 401, sin ser admin 403; admin → a su propio email', async () => {
  const handler = require('../api/business-weekly-digest.js');
  let res = respuesta();
  simularFetch(() => ({ ok: true, json: {} }));
  await handler({ method: 'POST', query: { prueba: ID_A }, headers: {} }, res);
  assert.equal(res.code, 401);

  simularFetch(url => (url.includes('/auth/v1/user') ? { ok: true, json: { id: 'u1', email: 'yo@ejemplo.com' } }
    : url.includes('admin_users') ? { ok: true, json: [] } : { ok: true, json: {} }));
  res = respuesta();
  await handler({ method: 'POST', query: { prueba: ID_A }, headers: { authorization: 'Bearer tok' } }, res);
  assert.equal(res.code, 403);

  const llamadas = simularFetch(url => (url.includes('/auth/v1/user') ? { ok: true, json: { id: 'adm', email: 'admin@ejemplo.com' } }
    : url.includes('admin_users') ? { ok: true, json: [{ user_id: 'adm' }] }
    : url.includes('resumen_semanal_prueba') ? { ok: true, json: base({ email: undefined, token_baja: undefined, prueba: true }) }
    : { ok: true, json: { id: 'e1' } }));
  res = respuesta();
  await handler({ method: 'POST', query: { prueba: ID_A }, headers: { authorization: 'Bearer tok' } }, res);
  assert.equal(res.code, 200);
  const envio = llamadas.find(l => l.url === 'https://api.resend.com/emails');
  assert.deepEqual(envio.body.to, ['admin@ejemplo.com']);
  assert.ok(envio.body.subject.startsWith('[Prueba]'));
  assert.equal(llamadas.find(l => l.url.includes('resumen_semanal_prueba')).headers.Authorization, 'Bearer tok');
});

test('baja: GET solo enseña el botón; POST con token da de baja; token malo no', async () => {
  const handler = require('../api/business-digest-unsubscribe.js');
  let llamadas = simularFetch(() => ({ ok: true, json: true }));
  let res = respuesta();
  await handler({ method: 'GET', query: { id: ID_A, t: TOKEN }, headers: {} }, res);
  assert.equal(res.code, 200);
  assert.match(res.body, /<form method="post"/);
  assert.equal(llamadas.length, 0, 'abrir el enlace no da de baja');

  res = respuesta();
  await handler({ method: 'GET', query: { id: 'x', t: 'y' }, headers: {} }, res);
  assert.equal(res.code, 400);

  llamadas = simularFetch(() => ({ ok: true, json: true }));
  res = respuesta();
  await handler({ method: 'POST', query: { id: ID_A, t: TOKEN }, body: 'List-Unsubscribe=One-Click', headers: {} }, res);
  assert.equal(res.code, 200);
  assert.match(res.body, /ya no recibirás el resumen/);
  assert.deepEqual(llamadas[0].body, { p_business_id: ID_A, p_token: TOKEN });

  simularFetch(() => ({ ok: true, json: false }));
  res = respuesta();
  await handler({ method: 'POST', query: {}, body: { id: ID_A, t: 'b'.repeat(64) }, headers: {} }, res);
  assert.equal(res.code, 400);
});
