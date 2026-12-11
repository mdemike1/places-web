// Mi perfil: el resumen de una línea de cada bloque plegado.
const test = require('node:test');
const assert = require('node:assert/strict');
const { horaCorta, resumenHorario, resumenDatos, resumenFotos, resumenContacto } = require('../business/perfil-resumen.js');

const turno = (open, close) => ({ open, close });
const abierto = (...shifts) => ({ open: true, shifts });
const cerrado = { open: false, shifts: [turno('13:00', '16:00')] };

test('horaCorta quita los :00', () => {
  assert.equal(horaCorta('13:00'), '13');
  assert.equal(horaCorta('09:30'), '9:30');
  assert.equal(horaCorta('00:30'), '0:30');
});

test('todos los días igual: L–D', () => {
  const d = abierto(turno('13:00', '16:00'), turno('20:00', '23:00'));
  const days = { mon: d, tue: d, wed: d, thu: d, fri: d, sat: d, sun: d };
  assert.equal(resumenHorario(days), 'L–D 13–16, 20–23');
});

test('agrupa días seguidos y marca los cerrados', () => {
  const semana = abierto(turno('20:00', '23:30'), turno('13:00', '16:00'));   // desordenado a propósito
  const finde = abierto(turno('13:00', '16:30'));
  const days = { mon: cerrado, tue: semana, wed: semana, thu: semana, fri: finde, sat: finde, sun: cerrado };
  assert.equal(resumenHorario(days), 'L cerrado · M–J 13–16, 20–23:30 · V–S 13–16:30 · D cerrado');
});

test('un día abierto sin turnos cuenta como cerrado', () => {
  const c = { open: true, shifts: [] };
  const days = { mon: c, tue: c, wed: c, thu: c, fri: c, sat: c, sun: c };
  assert.equal(resumenHorario(days), 'Cerrado todos los días');
});

test('datos: avisa si falta la descripción', () => {
  assert.deepEqual(resumenDatos({ nombre: 'Casa Marieta', cocina: 'Mediterránea', descripcion: 'Arroces' }), { texto: 'Casa Marieta · Mediterránea', falta: false });
  assert.deepEqual(resumenDatos({ nombre: 'Casa Marieta', cocina: '', descripcion: '  ' }), { texto: 'Casa Marieta · falta la descripción', falta: true });
});

test('fotos y contacto', () => {
  assert.deepEqual(resumenFotos(0), { texto: 'Sin fotos todavía', falta: true });
  assert.equal(resumenFotos(2).texto, '2 de 3 fotos');
  assert.equal(resumenContacto({ telefono: '+34 931', instagram: 'casa', reservas: 'https://x' }).texto, 'Teléfono, Instagram y reservas');
  assert.equal(resumenContacto({ telefono: '', instagram: 'casa', reservas: '' }).texto, 'Instagram');
  assert.equal(resumenContacto({}).texto, 'Sin datos de contacto');
});
