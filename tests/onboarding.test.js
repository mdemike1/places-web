// El onboarding se da por terminado con una descripción y un plato. Las fotos no
// cuentan: quien continúa sin ellas tiene que llegar al panel, no volver al mismo paso.
const test = require('node:test');
const assert = require('node:assert/strict');

// business-auth.js crea el cliente de Supabase al cargarse: en Node basta un doble.
global.supabase = { createClient: () => ({}) };
const { onboardingCompleto } = require('../business/business-auth.js');

test('con descripción y un plato está completo, aunque no tenga fotos', () => {
  assert.equal(onboardingCompleto({ hasLocalData: true, hasMenuItem: true }), true);
});

test('sin descripción no está completo', () => {
  assert.equal(onboardingCompleto({ hasLocalData: false, hasMenuItem: true }), false);
});

test('sin ningún plato no está completo', () => {
  assert.equal(onboardingCompleto({ hasLocalData: true, hasMenuItem: false }), false);
});

test('las fotos no aparecen en la regla', () => {
  // Si alguien vuelve a añadir hasPhotos a la condición, este test lo recuerda.
  assert.equal(onboardingCompleto({ hasLocalData: true, hasMenuItem: true, hasPhotos: false }), true);
});
