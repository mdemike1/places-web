// CIF, NIF y NIE en el registro: los tres se aceptan si su control es correcto.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizarDocumentoFiscal,
  analizarDocumentoFiscal,
  errorDocumentoFiscal,
} = require('../business/documento-fiscal.js');

test('normaliza mayúsculas, espacios, guiones y puntos', () => {
  assert.equal(normalizarDocumentoFiscal(' b-1234567.4 '), 'B12345674');
  assert.equal(normalizarDocumentoFiscal('12345678 z'), '12345678Z');
});

test('NIF de autónomo: letra correcta e incorrecta', () => {
  assert.deepEqual(analizarDocumentoFiscal('12345678Z'), { tipo: 'NIF', valido: true });
  assert.deepEqual(analizarDocumentoFiscal('00000000T'), { tipo: 'NIF', valido: true });
  assert.deepEqual(analizarDocumentoFiscal('12345678A'), { tipo: 'NIF', valido: false });
  assert.match(errorDocumentoFiscal('12345678A'), /NIF/);
});

test('NIE: X, Y y Z', () => {
  assert.deepEqual(analizarDocumentoFiscal('X1234567L'), { tipo: 'NIE', valido: true });
  assert.deepEqual(analizarDocumentoFiscal('Y1234567X'), { tipo: 'NIE', valido: true }); // 11234567 % 23 = 10 → X
  assert.deepEqual(analizarDocumentoFiscal('Z1234567R'), { tipo: 'NIE', valido: true }); // 21234567 % 23 = 1 → R
  assert.deepEqual(analizarDocumentoFiscal('X1234567A'), { tipo: 'NIE', valido: false });
  assert.match(errorDocumentoFiscal('X1234567A'), /NIE/);
});

test('CIF de sociedad: dígito de control', () => {
  // 1234567 → control 4 (letra D)
  assert.equal(errorDocumentoFiscal('B12345674'), null);     // B: siempre cifra
  assert.equal(analizarDocumentoFiscal('B1234567D').valido, false);  // B con letra: no vale
  assert.equal(analizarDocumentoFiscal('B12345675').valido, false);
  assert.match(errorDocumentoFiscal('B12345675'), /CIF/);
});

test('CIF con letra de control obligatoria (P, Q, S…) y con cualquiera de las dos (G, J…)', () => {
  assert.equal(analizarDocumentoFiscal('P1234567D').valido, true);
  assert.equal(analizarDocumentoFiscal('P12345674').valido, false);
  assert.equal(analizarDocumentoFiscal('G12345674').valido, true);
  assert.equal(analizarDocumentoFiscal('G1234567D').valido, true);
});

test('cosas que no son ningún documento', () => {
  for (const v of ['', 'hola', 'B1234567', '1234567Z', 'I12345674', 'X12345678']) {
    assert.equal(analizarDocumentoFiscal(v).valido, false, v);
    assert.ok(errorDocumentoFiscal(v), v);
  }
  assert.match(errorDocumentoFiscal(''), /CIF.*NIF/);
});

test('el mensaje de formato desconocido da un ejemplo de cada tipo', () => {
  const m = errorDocumentoFiscal('ABC');
  assert.match(m, /B12345678/);
  assert.match(m, /12345678Z/);
  assert.match(m, /X1234567L/);
});
