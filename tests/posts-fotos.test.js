// npm test  →  node --test "tests/**/*.test.js"
//
// Fotos del bucket "posts" con URL firmada (posts-fotos-shared.js). Tienen que funcionar
// con el bucket público (paso A) y con el privado (paso B).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  POSTS_PUBLIC_PREFIX,
  rutaFotoPost,
  urlsFirmadasPosts,
  firmarFotosPosts,
  _fotosPostsCache,
} = require('../posts-fotos-shared.js');

const url = (p) => POSTS_PUBLIC_PREFIX + p;
const firmada = (p) => `https://klkksarpfcohfqirxwoe.supabase.co/storage/v1/object/sign/posts/${p}?token=t`;

function clienteFalso(responder) {
  const llamadas = [];
  return {
    llamadas,
    storage: { from: (bucket) => ({ createSignedUrls: async (rutas, ttl) => { llamadas.push({ bucket, rutas, ttl }); return responder(rutas); } }) },
  };
}
const todoOk = (rutas) => ({ data: rutas.map((p) => ({ path: p, signedUrl: firmada(p), error: null })), error: null });

test.beforeEach(() => _fotosPostsCache.clear());

test('rutaFotoPost: solo URLs públicas del bucket posts', () => {
  assert.equal(rutaFotoPost(url('u1/1_main.jpg')), 'u1/1_main.jpg');
  assert.equal(rutaFotoPost(url('avatars/u1.jpg?width=96')), 'avatars/u1.jpg');
  assert.equal(rutaFotoPost('https://klkksarpfcohfqirxwoe.supabase.co/storage/v1/object/public/business-docs/x.jpg'), null);
  assert.equal(rutaFotoPost(null), null);
});

test('firma todas de una vez, con caché, y deja igual las que no son del bucket', async () => {
  const c = clienteFalso(todoOk);
  const otra = 'https://ejemplo.com/foto.jpg';
  const r = await urlsFirmadasPosts([url('u1/a.jpg'), otra, url('u1/b.jpg'), url('u1/a.jpg')], c);
  assert.deepEqual(r, [firmada('u1/a.jpg'), otra, firmada('u1/b.jpg'), firmada('u1/a.jpg')]);
  assert.equal(c.llamadas.length, 1);
  assert.deepEqual(c.llamadas[0], { bucket: 'posts', rutas: ['u1/a.jpg', 'u1/b.jpg'], ttl: 3600 });
  await urlsFirmadasPosts([url('u1/a.jpg')], c);
  assert.equal(c.llamadas.length, 1, 'la segunda vez sale de la caché');
});

test('si no se puede firmar (RLS, error o sin red), se usa la URL original', async () => {
  const denegada = clienteFalso((rutas) => ({ data: rutas.map((p) => ({ path: p, signedUrl: null, error: 'not found' })), error: null }));
  assert.deepEqual(await urlsFirmadasPosts([url('u2/x.jpg')], denegada), [url('u2/x.jpg')]);
  const conError = clienteFalso(() => ({ data: null, error: { message: 'boom' } }));
  assert.deepEqual(await urlsFirmadasPosts([url('u2/y.jpg')], conError), [url('u2/y.jpg')]);
  const lanza = { storage: { from: () => ({ createSignedUrls: async () => { throw new Error('sin red'); } }) } };
  assert.deepEqual(await urlsFirmadasPosts([url('u2/z.jpg')], lanza), [url('u2/z.jpg')]);
});

test('firmarFotosPosts pone el src a las <img data-foto-post> que no lo tienen', async () => {
  const img = (dataUrl, src) => {
    const attrs = { 'data-foto-post': dataUrl, ...(src ? { src } : {}) };
    return { getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; }, attrs };
  };
  const a = img(url('u1/a.jpg'));
  const yaTiene = img(url('u1/b.jpg'), 'algo');
  const raiz = { querySelectorAll: (sel) => { assert.equal(sel, 'img[data-foto-post]'); return [a, yaTiene]; } };
  await firmarFotosPosts(raiz, clienteFalso(todoOk));
  assert.equal(a.attrs.src, firmada('u1/a.jpg'));
  assert.equal(yaTiene.attrs.src, 'algo');
});

// Ninguna página puede pintar una foto del bucket posts con src directo: con el bucket
// privado no cargaría. Las fotos de platos y del restaurante son de business-docs.
test('las páginas pintan las fotos de posts con data-foto-post y cargan el script', () => {
  const raiz = path.join(__dirname, '..');
  const paginas = ['carta-publica.html', 'perfil-publico.html', 'admin.html', 'business/admin.html', 'business/dashboard.html', 'business/reviews.html'];
  for (const p of paginas) {
    const html = fs.readFileSync(path.join(raiz, p), 'utf8');
    assert.ok(html.includes('<script src="/posts-fotos-shared.js"></script>'), `${p}: falta el script`);
    assert.ok(html.includes('firmarFotosPosts('), `${p}: no llama a firmarFotosPosts`);
    const directas = [...html.matchAll(/<img[^>]*\bsrc="\$\{(?:esc|escHtml)\(([^)]*)\)\}"/g)]
      .map((m) => m[1])
      .filter((expr) => /(p\.photo_url|selfie_url|avatar_url|photos\[0\]|\bphoto\b)/.test(expr));
    assert.deepEqual(directas, [], `${p}: fotos de posts con src directo`);
  }
});
