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

// ── Visitas y platos ────────────────────────────────────────────────────────
const { compararSemanas, textoComparacion, platosMasAbiertos, postsDeLaCartaPublica, platosMasFotografiados } = require('../business/panel-inicio.js');
const DIA = 24 * 60 * 60 * 1000;
const AHORA = Date.UTC(2026, 11, 8, 12);
const ev = (dias, hash) => ({ visitor_hash: hash, created_at: new Date(AHORA - dias * DIA).toISOString() });

test('visitas: una por persona y día, esta semana frente a la anterior', () => {
  const r = compararSemanas([ev(0, 'a'), ev(0, 'a'), ev(1, 'b'), ev(6.9, 'c'), ev(7.1, 'd'), ev(13, 'e'), ev(20, 'f')], AHORA);
  assert.deepEqual(r, { actual: 3, anterior: 2, diferencia: 1 });
});

test('texto de la comparación', () => {
  assert.equal(textoComparacion({ actual: 5, anterior: 2, diferencia: 3 }).texto, '▲ 3 más que la semana anterior');
  assert.equal(textoComparacion({ actual: 1, anterior: 4, diferencia: -3 }).texto, '▼ 3 menos que la semana anterior');
  assert.equal(textoComparacion({ actual: 2, anterior: 2, diferencia: 0 }).texto, 'Igual que la semana anterior');
  assert.equal(textoComparacion({ actual: 0, anterior: 0, diferencia: 0 }).texto, 'Aún sin visitas');
});

test('platos más abiertos: agrupa mayúsculas y espacios', () => {
  const e = n => ({ event_type: 'item_expand', metadata: { item_name: n } });
  const top = platosMasAbiertos([e('Croquetas'), e(' croquetas '), e('Arroz negro'), e(null), { event_type: 'page_view' }], 3);
  assert.deepEqual(top, [{ nombre: 'Croquetas', veces: 2 }, { nombre: 'Arroz negro', veces: 1 }]);
});

test('platos fotografiados: solo posts de la carta pública', () => {
  const p = (dish, perfil, dias) => ({ dish, profiles: perfil, created_at: new Date(AHORA - dias * DIA).toISOString() });
  const posts = [
    p('Arroz negro', { is_private: false }, 1),
    p('Arroz negro', { is_private: null }, 2),     // null = público, como en SQL
    p('Arroz negro', { is_private: true }, 3),     // privado: no cuenta
    p('Croquetas', null, 4),                       // perfil no legible: no cuenta
    p('Croquetas', { username: 'x' }, 5),           // sin el campo: no cuenta
    p('Bombas', { is_private: false }, 6),
  ];
  assert.deepEqual(platosMasFotografiados(posts, { status: 'verified' }, 3), [{ nombre: 'Arroz negro', veces: 2 }, { nombre: 'Bombas', veces: 1 }]);
  assert.deepEqual(platosMasFotografiados(posts, { status: 'pending' }, 3), []);   // pendiente: su carta no es pública
});

test('carta pública: como mucho los 60 posts más recientes', () => {
  const muchos = Array.from({ length: 70 }, (_, i) => ({ dish: i < 10 ? 'Viejo' : 'Nuevo', profiles: { is_private: false },
    created_at: new Date(AHORA - (70 - i) * DIA).toISOString() }));
  const visibles = postsDeLaCartaPublica(muchos, { status: 'verified' });
  assert.equal(visibles.length, 60);
  assert.ok(visibles.every(x => x.dish === 'Nuevo'));
});
