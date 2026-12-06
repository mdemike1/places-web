// npm test  →  node --test "tests/**/*.test.js"  (sin dependencias: node:test y node:assert vienen con Node)
//
// Un restaurante verificado no puede cambiar su nombre, CIF ni dirección desde el
// panel: lo impide la base de datos (protect_business_fields → 'verified_identity_locked')
// y el panel no envía esos campos para que el resto del perfil se siga guardando.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  CAMPOS_IDENTIDAD_NEGOCIO,
  identidadBloqueada,
  sinCamposDeIdentidad,
} = require('../business/identidad-negocio.js');

const CAMBIOS = {
  restaurant_name: 'Otro nombre',
  address: 'Calle Falsa 1',
  city: 'Madrid',
  lat: 40.4,
  lng: -3.7,
  address_components: { city: 'Madrid' },
  description: 'Cocina de mercado',
  hours: { mon: [] },
  photos: ['a.jpg'],
  booking_url: 'https://reservas.example',
  public_phone: '+34 600 000 000',
  instagram: 'bar',
  cuisine_type: 'mediterranea',
};

test('solo los negocios verificados tienen la identidad bloqueada', () => {
  assert.equal(identidadBloqueada({ status: 'verified' }), true);
  for (const status of ['pending', 'rejected', undefined]) {
    assert.equal(identidadBloqueada({ status }), false);
  }
  assert.equal(identidadBloqueada(null), false);
});

test('verificado: no se envían nombre, CIF, dirección, ciudad ni coordenadas', () => {
  const enviados = sinCamposDeIdentidad({ ...CAMBIOS, cif: 'B12345678' }, { status: 'verified' });
  for (const campo of CAMPOS_IDENTIDAD_NEGOCIO) assert.equal(campo in enviados, false, campo);
  // El resto del perfil sí se guarda
  for (const campo of ['description', 'hours', 'photos', 'booking_url', 'public_phone', 'instagram', 'cuisine_type']) {
    assert.deepEqual(enviados[campo], CAMBIOS[campo], campo);
  }
});

test('pendiente: se envía todo, también el nombre y la dirección', () => {
  assert.deepEqual(sinCamposDeIdentidad(CAMBIOS, { status: 'pending' }), CAMBIOS);
});

test('no modifica el objeto recibido', () => {
  const original = { ...CAMBIOS };
  sinCamposDeIdentidad(original, { status: 'verified' });
  assert.deepEqual(original, CAMBIOS);
});

test('los campos bloqueados son los mismos que bloquea la base de datos', () => {
  assert.deepEqual(
    [...CAMPOS_IDENTIDAD_NEGOCIO].sort(),
    ['address', 'address_components', 'cif', 'city', 'lat', 'lng', 'restaurant_name'],
  );
});

test('perfil.html carga identidad-negocio.js y filtra los cambios al guardar', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'business', 'perfil.html'), 'utf8');
  const posScript = html.indexOf('<script src="identidad-negocio.js"></script>');
  const posInline = html.indexOf('let bizAccount');
  assert.ok(posScript > 0, 'falta <script src="identidad-negocio.js">');
  assert.ok(posScript < posInline, 'identidad-negocio.js tiene que cargarse antes del script de la página');
  assert.match(html, /const updates = sinCamposDeIdentidad\(cambios, bizAccount\);/);
  assert.match(html, /\.update\(updates\)/);
});
