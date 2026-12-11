// Panel de inicio: "Lo siguiente" muestra una sola tarea, en un orden fijo.
const test = require('node:test');
const assert = require('node:assert/strict');
const { siguienteTarea, listaComprobacion, saludo, nombrePila } = require('../business/panel-inicio.js');

const COMPLETO = { status: 'verified', docEnviado: true, tieneDescripcion: true, tieneFotos: true, tieneHorario: true, numPlatos: 12, qrDescargado: true };
const clave = e => siguienteTarea({ ...COMPLETO, ...e }).clave;

test('rechazado va primero', () => {
  assert.equal(clave({ status: 'rejected', tieneFotos: false }), 'verificacion-rechazada');
});

test('pendiente sin documento: verificar, antes que las fotos', () => {
  assert.equal(clave({ status: 'pending', docEnviado: false, tieneFotos: false }), 'verificacion');
});

test('la descripción va antes que las fotos, y ninguna de las dos antes que la verificación', () => {
  assert.equal(clave({ tieneDescripcion: false, tieneFotos: false }), 'descripcion');
  assert.equal(clave({ status: 'pending', docEnviado: false, tieneDescripcion: false }), 'verificacion');
});

test('después: fotos, horario y carta', () => {
  assert.equal(clave({ tieneFotos: false, tieneHorario: false }), 'fotos');
  assert.equal(clave({ tieneHorario: false, numPlatos: 1 }), 'horario');
  assert.equal(clave({ numPlatos: 2 }), 'carta');
});

test('pendiente con documento y todo lo demás hecho: en revisión, sin pedir el QR', () => {
  const t = siguienteTarea({ ...COMPLETO, status: 'pending', qrDescargado: false });
  assert.equal(t.clave, 'revision');
  assert.equal(t.accion.tipo, null);
});

test('verificado: el QR, y cuando ya está, compartir', () => {
  assert.equal(clave({ qrDescargado: false }), 'qr');
  assert.equal(clave({}), 'listo');
});

test('la carta dice cuántos platos hay, en singular y plural', () => {
  assert.match(siguienteTarea({ ...COMPLETO, numPlatos: 1 }).texto, /1 plato\./);
  assert.match(siguienteTarea({ ...COMPLETO, numPlatos: 3 }).texto, /3 platos/);
});

test('lista de comprobación', () => {
  const l = listaComprobacion({ ...COMPLETO, status: 'pending', docEnviado: true, tieneFotos: false });
  assert.equal(l.length, 6);
  assert.equal(l.find(i => i.texto.startsWith('Fotos')).hecho, false);
  assert.equal(l.find(i => i.texto.startsWith('Descripción')).hecho, true);
  assert.equal(listaComprobacion({ ...COMPLETO, tieneDescripcion: false })[0].texto, 'Descripción (sin escribir)');
  assert.equal(l.find(i => i.texto.startsWith('Verificación')).texto, 'Verificación en revisión');
});

test('saludo y nombre de pila', () => {
  assert.equal(saludo(9), 'Buenos días');
  assert.equal(saludo(16), 'Buenas tardes');
  assert.equal(saludo(23), 'Buenas noches');
  assert.equal(saludo(3), 'Buenas noches');
  assert.equal(nombrePila('  Ana García López '), 'Ana');
  assert.equal(nombrePila(''), null);
  assert.equal(nombrePila(null), null);
});
