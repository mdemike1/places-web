// business/fotos-shared.js — Preparar las fotos del restaurante antes de subirlas
// (perfil.html: fotos del local; carta.html: foto de cada plato).
//
// Antes se subía el archivo tal cual: hasta 8 MB por foto desde el móvil, sin
// reducir, y un HEIC de iPhone se guardaba con extensión .jpg aunque por dentro
// seguía siendo HEIC (Chrome y Android no lo pintan). Ahora cada foto se redibuja en
// el navegador: lado mayor de 1600 px como mucho y JPEG al 82 %. De paso se quitan
// los metadatos EXIF (incluida la ubicación GPS) que trae la foto del móvil.
//
// Sin dependencias: en el navegador quedan como funciones globales y en Node se
// exportan las funciones puras para los tests (tests/fotos.test.js).

const FOTO_LADO_MAX = 1600;
const FOTO_CALIDAD_JPEG = 0.82;
const FOTO_MAX_ORIGINAL_BYTES = 30 * 1024 * 1024;   // el original; lo subido es mucho menor
// Lo que se ofrece al elegir archivo. Sin image/heic a propósito: así el iPhone
// entrega la foto ya convertida a JPEG.
const FOTO_ACCEPT = 'image/jpeg,image/png,image/webp';

// Versión "cabecera" de las fotos del local: la que enseñan /r/:id y /n/:id arriba,
// en una franja de 150-230 px de alto. Recortada a esa forma (8:3) y más comprimida,
// pesa una fracción de la foto entera. Sin Image Transformations (no está en el plan
// gratuito de Supabase) se prepara aquí, al subir.
const CABECERA = { ancho: 960, alto: 360, calidad: 0.72 };   // ~60-70 KB; la franja mide 390-1440 × 150-230 px, bajo un velo oscuro

class ErrorFoto extends Error {
  constructor(mensaje) { super(mensaje); this.name = 'ErrorFoto'; }
}

/** Medidas finales manteniendo la proporción; nunca amplía una foto pequeña. */
function medidasRedimension(ancho, alto, ladoMax) {
  const max = ladoMax ?? FOTO_LADO_MAX;
  if (!(ancho > 0) || !(alto > 0)) return { ancho: 0, alto: 0 };
  if (ancho <= max && alto <= max) return { ancho, alto };
  const k = max / Math.max(ancho, alto);
  return { ancho: Math.max(1, Math.round(ancho * k)), alto: Math.max(1, Math.round(alto * k)) };
}

/**
 * Ruta versionada de la foto de un plato: {negocio}/carta/{plato}-{marca de tiempo}.jpg.
 * Cada foto nueva tiene una URL nueva, así que ni el navegador ni la caché de Storage
 * siguen enseñando la anterior (antes se sobrescribía {plato}.{ext} con upsert).
 */
function rutaFotoPlato(businessId, itemId, ahoraMs) {
  return `${businessId}/carta/${itemId}-${ahoraMs ?? Date.now()}.jpg`;
}

/**
 * Ruta de una foto del local: {negocio}/photos/{marca de tiempo}_{aleatorio}-v2.jpg.
 * "-v2" dice que a su lado está su versión de cabecera (rutaCabecera): las páginas
 * públicas lo saben por el nombre, sin preguntar a la base de datos.
 */
function rutaFotoLocal(businessId, ahoraMs, aleatorio) {
  return `${businessId}/photos/${ahoraMs ?? Date.now()}_${aleatorio ?? Math.random().toString(36).slice(2)}-v2.jpg`;
}

/** Ruta de la versión de cabecera de una foto "-v2"; null en las anteriores (no la tienen). */
function rutaCabecera(ruta) {
  return /-v2\.jpg$/.test(String(ruta || '')) ? String(ruta).replace(/-v2\.jpg$/, '-v2-cabecera.jpg') : null;
}

/** Las rutas que hay que borrar de Storage al quitar estas fotos (con su cabecera, si la tienen). */
function rutasConCabecera(rutas) {
  return [...new Set((rutas || []).flatMap(r => [r, rutaCabecera(r)].filter(Boolean)))];
}

/**
 * Recorte centrado a la forma de la cabecera (8:3) y tamaño final: como mucho 960×360,
 * sin ampliar una foto pequeña. Devuelve { sx, sy, sw, sh, ancho, alto }.
 */
function medidasCabecera(ancho, alto) {
  if (!(ancho > 0) || !(alto > 0)) return { sx: 0, sy: 0, sw: 0, sh: 0, ancho: 0, alto: 0 };
  const forma = CABECERA.ancho / CABECERA.alto;
  let sw = ancho, sh = Math.round(ancho / forma);
  if (sh > alto) { sh = alto; sw = Math.round(alto * forma); }
  const sx = Math.round((ancho - sw) / 2), sy = Math.round((alto - sh) / 2);
  const k = Math.min(1, CABECERA.ancho / sw);
  return { sx, sy, sw, sh, ancho: Math.round(sw * k), alto: Math.round(sh * k) };
}

/**
 * Lista de fotos del perfil que se guarda en business_accounts.photos: las que ya
 * había menos las que se quitan, más las recién subidas. No modifica las entradas.
 */
function fotosTrasGuardar(actuales, quitadas, nuevas) {
  const fuera = new Set(quitadas || []);
  return [...(actuales || []).filter(p => !fuera.has(p)), ...(nuevas || [])];
}

// Abre la imagen con lo que tenga el navegador. createImageBitmap respeta la
// orientación EXIF; si no está o falla, se usa un <img>. Devuelve { fuente, cerrar }.
async function abrirImagen(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { fuente: bmp, ancho: bmp.width, alto: bmp.height, cerrar: () => bmp.close && bmp.close() };
    } catch (_) { /* se prueba con <img> */ }
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch (_) {
    URL.revokeObjectURL(url);
    return null;
  }
  return { fuente: img, ancho: img.naturalWidth, alto: img.naturalHeight, cerrar: () => URL.revokeObjectURL(url) };
}

/**
 * Devuelve un File JPEG listo para subir (≤ 1600 px de lado, 82 %), o lanza ErrorFoto
 * con un mensaje para el hostelero.
 */
async function prepararFoto(file) {
  if (!file) throw new ErrorFoto('No se ha elegido ninguna foto.');
  if (file.type && !file.type.startsWith('image/')) {
    throw new ErrorFoto('Ese archivo no es una foto. Elige una foto en JPG o PNG.');
  }
  if (file.size > FOTO_MAX_ORIGINAL_BYTES) {
    throw new ErrorFoto('Esa foto es demasiado grande (más de 30 MB). Elige otra.');
  }

  const abierta = await abrirImagen(file);
  if (!abierta || !abierta.ancho || !abierta.alto) {
    throw new ErrorFoto('No podemos abrir esa foto. Prueba con otra en JPG o PNG. En iPhone puedes cambiarlo en Ajustes › Cámara › Formatos › Más compatible.');
  }

  const { ancho, alto } = medidasRedimension(abierta.ancho, abierta.alto, FOTO_LADO_MAX);
  const canvas = document.createElement('canvas');
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';                 // un PNG con transparencia no queda negro en JPEG
  ctx.fillRect(0, 0, ancho, alto);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(abierta.fuente, 0, 0, ancho, alto);
  abierta.cerrar();

  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', FOTO_CALIDAD_JPEG));
  if (!blob) throw new ErrorFoto('No hemos podido preparar la foto. Inténtalo de nuevo.');
  return new File([blob], 'foto.jpg', { type: 'image/jpeg' });
}

/** La versión de cabecera (File JPEG) de una foto ya elegida. */
async function prepararCabecera(file) {
  const abierta = await abrirImagen(file);
  if (!abierta || !abierta.ancho || !abierta.alto) throw new ErrorFoto('No hemos podido preparar la foto. Prueba con otra.');
  const m = medidasCabecera(abierta.ancho, abierta.alto);
  const canvas = document.createElement('canvas');
  canvas.width = m.ancho;
  canvas.height = m.alto;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, m.ancho, m.alto);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(abierta.fuente, m.sx, m.sy, m.sw, m.sh, 0, 0, m.ancho, m.alto);
  abierta.cerrar();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', CABECERA.calidad));
  if (!blob) throw new ErrorFoto('No hemos podido preparar la foto. Inténtalo de nuevo.');
  return new File([blob], 'cabecera.jpg', { type: 'image/jpeg' });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    FOTO_LADO_MAX, FOTO_CALIDAD_JPEG, FOTO_ACCEPT, CABECERA,
    medidasRedimension, rutaFotoPlato, rutaFotoLocal, fotosTrasGuardar,
    rutaCabecera, rutasConCabecera, medidasCabecera,
  };
}
