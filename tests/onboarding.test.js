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
