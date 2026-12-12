// Origen de las visitas a la carta pública (D14): solo valores conocidos.
const test = require('node:test');
const assert = require('node:assert/strict');
const { origenDeVisita, enlaceConOrigen, repartoPorOrigen } = require('../origen-shared.js');

test('origen de la URL', () => {
  assert.equal(origenDeVisita('?o=wa'), 'wa');
  assert.equal(origenDeVisita('?o=QR'), 'qr');
  assert.equal(origenDeVisita('?x=1&o=link'), 'link');
  assert.equal(origenDeVisita(''), null);            // QR ya impresos: sin origen
  assert.equal(origenDeVisita('?o='), null);
  assert.equal(origenDeVisita('?o=facebook'), 'otro');
  assert.equal(origenDeVisita('?o=<script>'), 'otro'); // nunca se guarda lo escrito
});

test('enlaces con origen', () => {
  assert.equal(enlaceConOrigen('https://yumlist.app/r/abc', 'ig'), 'https://yumlist.app/r/abc?o=ig');
  assert.equal(enlaceConOrigen('https://yumlist.app/r/abc', 'nada'), 'https://yumlist.app/r/abc');
});

test('reparto por origen para Métricas', () => {
  const ev = o => ({ event_type: 'page_view', metadata: o === undefined ? null : { origen: o } });
  const r = repartoPorOrigen([ev('qr'), ev('qr'), ev('wa'), ev(), ev('raro'), { event_type: 'item_expand', metadata: { origen: 'qr' } }, ev('otro')]);
  assert.deepEqual(r, [['QR de mesa', 2], ['Otro', 2], ['WhatsApp', 1], ['Sin origen', 1]]);
});
