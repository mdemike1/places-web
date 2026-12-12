// Fotos del local y de los platos: tamaño, rutas versionadas y qué se guarda.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  FOTO_LADO_MAX, FOTO_CALIDAD_JPEG, FOTO_ACCEPT,
  medidasRedimension, rutaFotoPlato, rutaFotoLocal, fotosTrasGuardar,
} = require('../business/fotos-shared.js');

test('1600 px de lado como mucho y JPEG al 82 %', () => {
  assert.equal(FOTO_LADO_MAX, 1600);
  assert.equal(FOTO_CALIDAD_JPEG, 0.82);
});

test('reduce manteniendo la proporción, en horizontal y en vertical', () => {
  assert.deepEqual(medidasRedimension(4000, 3000), { ancho: 1600, alto: 1200 });
  assert.deepEqual(medidasRedimension(3024, 4032), { ancho: 1200, alto: 1600 });
});

test('una foto pequeña no se amplía', () => {
  assert.deepEqual(medidasRedimension(800, 600), { ancho: 800, alto: 600 });
  assert.deepEqual(medidasRedimension(1600, 1600), { ancho: 1600, alto: 1600 });
});

test('medidas imposibles no rompen', () => {
  assert.deepEqual(medidasRedimension(0, 600), { ancho: 0, alto: 0 });
  assert.deepEqual(medidasRedimension(NaN, 600), { ancho: 0, alto: 0 });
});

test('no se ofrece HEIC al elegir archivo (el iPhone entrega JPEG)', () => {
  assert.ok(!FOTO_ACCEPT.includes('heic'));
  assert.ok(FOTO_ACCEPT.includes('image/jpeg'));
});

test('ruta de la foto de un plato: versionada y siempre .jpg', () => {
  assert.equal(rutaFotoPlato('neg', 'plato1', 1765000000000), 'neg/carta/plato1-1765000000000.jpg');
  assert.notEqual(rutaFotoPlato('neg', 'plato1', 1), rutaFotoPlato('neg', 'plato1', 2));
});

test('ruta de una foto del local: siempre .jpg', () => {
  assert.equal(rutaFotoLocal('neg', 5, 'abc'), 'neg/photos/5_abc-v2.jpg');
});

test('fotos que se guardan: las de antes menos las quitadas más las nuevas', () => {
  const actuales = ['a.jpg', 'b.jpg', 'c.jpg'];
  const quitadas = ['b.jpg'];
  assert.deepEqual(fotosTrasGuardar(actuales, quitadas, ['n.jpg']), ['a.jpg', 'c.jpg', 'n.jpg']);
  assert.deepEqual(actuales, ['a.jpg', 'b.jpg', 'c.jpg']);   // no se modifica la entrada
  assert.deepEqual(fotosTrasGuardar(null, null, null), []);
});

// Cabecera ligera de las páginas públicas: solo las fotos "-v2" la tienen.
test('ruta de la cabecera y rutas a borrar', () => {
  const { rutaCabecera, rutasConCabecera } = require('../business/fotos-shared.js');
  assert.equal(rutaCabecera('neg/photos/5_abc-v2.jpg'), 'neg/photos/5_abc-v2-cabecera.jpg');
  assert.equal(rutaCabecera('neg/photos/1776018530969_yainj5k6qvp.jpg'), null);   // las de antes
  assert.equal(rutaCabecera(null), null);
  assert.deepEqual(rutasConCabecera(['a/photos/1_x-v2.jpg', 'a/photos/old.jpg']),
    ['a/photos/1_x-v2.jpg', 'a/photos/1_x-v2-cabecera.jpg', 'a/photos/old.jpg']);
});

test('recorte de la cabecera: centrado, 8:3, sin ampliar', () => {
  const { medidasCabecera } = require('../business/fotos-shared.js');
  assert.deepEqual(medidasCabecera(1600, 1200), { sx: 0, sy: 300, sw: 1600, sh: 600, ancho: 960, alto: 360 });
  assert.deepEqual(medidasCabecera(1000, 200), { sx: 234, sy: 0, sw: 533, sh: 200, ancho: 533, alto: 200 });
  assert.deepEqual(medidasCabecera(0, 10).ancho, 0);
});
