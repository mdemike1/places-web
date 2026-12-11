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

/** Ruta de una foto del local: {negocio}/photos/{marca de tiempo}_{aleatorio}.jpg */
function rutaFotoLocal(businessId, ahoraMs, aleatorio) {
  return `${businessId}/photos/${ahoraMs ?? Date.now()}_${aleatorio ?? Math.random().toString(36).slice(2)}.jpg`;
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

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    FOTO_LADO_MAX, FOTO_CALIDAD_JPEG, FOTO_ACCEPT,
    medidasRedimension, rutaFotoPlato, rutaFotoLocal, fotosTrasGuardar,
  };
}
