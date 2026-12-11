// Botón "Llamar" de las páginas públicas: el href solo con dígitos y + (A14).
const test = require('node:test');
const assert = require('node:assert/strict');
const { enlaceTelefono } = require('../telefono-shared.js');

test('formatos habituales', () => {
  assert.equal(enlaceTelefono('+34 931 234 567'), 'tel:+34931234567');
  assert.equal(enlaceTelefono('931-23-45-67'), 'tel:931234567');
  assert.equal(enlaceTelefono(' (+34) 600 00 00 00 '), 'tel:34600000000');   // el + no va al principio
});

test('vacío o sin sentido: sin botón', () => {
  assert.equal(enlaceTelefono(''), null);
  assert.equal(enlaceTelefono(null), null);
  assert.equal(enlaceTelefono('llámanos'), null);
  assert.equal(enlaceTelefono('123'), null);
  assert.equal(enlaceTelefono('1'.repeat(16)), null);
});

test('nada que no sea dígito o + llega al enlace', () => {
  const href = enlaceTelefono('+34 931"><script>alert(1)</script> 234 567');
  assert.match(href, /^tel:\+[0-9]+$/);
});
