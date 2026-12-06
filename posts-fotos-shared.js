// posts-fotos-shared.js — Fotos del bucket "posts" (fotos de visitas, selfies,
// reacciones y avatares de la app) con URL firmada.
//
// En la base de datos se guarda la URL PÚBLICA (…/storage/v1/object/public/posts/<ruta>).
// Para que el bucket pueda pasar a privado, las páginas no la usan como src: pintan
//   <img data-foto-post="<url guardada>" alt="">
// sin src, y después llaman a firmarFotosPosts(elemento), que pide las URL firmadas
// (createSignedUrls) de todas las de una vez y les pone el src. Storage solo firma lo
// que las reglas de lectura dejan ver a quien pregunta (sin sesión: solo la foto
// principal de la carta pública). Si no se puede firmar, se usa la URL original: vale
// mientras el bucket siga siendo público.
//
// Sin dependencias: en el navegador usa el cliente `sb` de la página; en Node se exporta
// para los tests (tests/posts-fotos.test.js).

const POSTS_PUBLIC_PREFIX = 'https://klkksarpfcohfqirxwoe.supabase.co/storage/v1/object/public/posts/';
const FOTOS_POSTS_TTL_S = 60 * 60;
const _fotosPostsCache = new Map(); // ruta -> { url, caduca }

/** Ruta dentro del bucket "posts" de una URL pública guardada, o null si no es de ese bucket. */
function rutaFotoPost(url) {
  if (typeof url !== 'string' || !url.startsWith(POSTS_PUBLIC_PREFIX)) return null;
  const resto = url.slice(POSTS_PUBLIC_PREFIX.length).split(/[?#]/)[0];
  if (!resto) return null;
  try { return decodeURIComponent(resto); } catch (_) { return resto; }
}

/**
 * URL lista para usar como src, en el mismo orden que `urls`: firmada si es del bucket
 * posts y se puede firmar; la original en cualquier otro caso.
 */
async function urlsFirmadasPosts(urls, cliente) {
  const c = cliente || (typeof sb !== 'undefined' ? sb : null);
  const ahora = Date.now();
  const pendientes = [];
  for (const u of urls) {
    const ruta = rutaFotoPost(u);
    const enCache = ruta && _fotosPostsCache.get(ruta);
    if (ruta && !(enCache && enCache.caduca - ahora > 5 * 60 * 1000) && !pendientes.includes(ruta)) pendientes.push(ruta);
  }
  for (let i = 0; c && i < pendientes.length; i += 100) {
    const tanda = pendientes.slice(i, i + 100);
    try {
      const { data, error } = await c.storage.from('posts').createSignedUrls(tanda, FOTOS_POSTS_TTL_S);
      if (!error && Array.isArray(data)) {
        for (const d of data) {
          if (d && !d.error && d.signedUrl && d.path) {
            _fotosPostsCache.set(d.path, { url: d.signedUrl, caduca: ahora + FOTOS_POSTS_TTL_S * 1000 });
          }
        }
      }
    } catch (_) { /* sin red: se usan las URL originales */ }
  }
  return urls.map(u => {
    const ruta = rutaFotoPost(u);
    const enCache = ruta && _fotosPostsCache.get(ruta);
    return enCache ? enCache.url : u;
  });
}

/** Pone el src (firmado) a todas las <img data-foto-post> de `raiz` que aún no lo tienen. */
async function firmarFotosPosts(raiz, cliente) {
  const imgs = [...(raiz || document).querySelectorAll('img[data-foto-post]')].filter(img => !img.getAttribute('src'));
  if (!imgs.length) return;
  const urls = imgs.map(img => img.getAttribute('data-foto-post'));
  const listas = await urlsFirmadasPosts(urls, cliente);
  imgs.forEach((img, i) => { if (listas[i]) img.setAttribute('src', listas[i]); });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { POSTS_PUBLIC_PREFIX, rutaFotoPost, urlsFirmadasPosts, firmarFotosPosts, _fotosPostsCache };
}
