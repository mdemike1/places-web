// El onboarding se da por terminado con nombre, dirección y un plato. La descripción y
// las fotos no cuentan: quien continúa sin ellas tiene que llegar al panel.
const test = require('node:test');
const assert = require('node:assert/strict');

// business-auth.js crea el cliente de Supabase al cargarse: en Node basta un doble.
global.supabase = { createClient: () => ({}) };
const { onboardingCompleto } = require('../business/business-auth.js');

test('con nombre, dirección y un plato está completo, sin descripción ni fotos', () => {
  assert.equal(onboardingCompleto({ tieneNombre: true, tieneDireccion: true, hasMenuItem: true }), true);
});

test('sin nombre o sin dirección no está completo', () => {
  assert.equal(onboardingCompleto({ tieneNombre: false, tieneDireccion: true, hasMenuItem: true }), false);
  assert.equal(onboardingCompleto({ tieneNombre: true, tieneDireccion: false, hasMenuItem: true }), false);
});

test('sin ningún plato no está completo', () => {
  assert.equal(onboardingCompleto({ tieneNombre: true, tieneDireccion: true, hasMenuItem: false }), false);
});

test('la descripción y las fotos no aparecen en la regla', () => {
  // Si alguien vuelve a añadirlas a la condición, este test lo recuerda.
  assert.equal(onboardingCompleto({ tieneNombre: true, tieneDireccion: true, hasMenuItem: true, hasLocalData: false, hasPhotos: false }), true);
});

// ── Errores de carga ────────────────────────────────────────────────────────
const { datosOError, ErrorDeCarga, esSesionCaducada } = require('../business/business-auth.js');

test('datosOError devuelve los datos si no hay error', () => {
  assert.deepEqual(datosOError({ data: [1, 2], error: null }, 'x'), [1, 2]);
});

test('datosOError lanza ErrorDeCarga en vez de devolver vacío', () => {
  const consola = console.error; console.error = () => {};
  try {
    assert.throws(() => datosOError({ data: null, error: { message: 'internal error' }, status: 500 }, 'menciones'), ErrorDeCarga);
  } finally { console.error = consola; }
});

test('reconoce una sesión caducada', () => {
  assert.equal(esSesionCaducada({ message: 'JWT expired' }), true);
  assert.equal(esSesionCaducada({ code: 'PGRST301' }), true);
  assert.equal(esSesionCaducada({ message: 'x' }, 401), true);
  assert.equal(esSesionCaducada({ message: 'internal error' }, 500), false);
});

// A13: el tiempo medio en la carta, en segundos por debajo de 2 minutos.
test('formatoDuracion', () => {
  const { formatoDuracion } = require('../business/business-auth.js');
  assert.equal(formatoDuracion(0), '0 s');
  assert.equal(formatoDuracion(29.6), '30 s');
  assert.equal(formatoDuracion(45), '45 s');
  assert.equal(formatoDuracion(89), '89 s');
  assert.equal(formatoDuracion(119), '119 s');
  assert.equal(formatoDuracion(150), '3 min');
  assert.equal(formatoDuracion(null), '—');
});
