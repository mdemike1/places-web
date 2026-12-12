// Kit del QR para imprimir (D9 + A24): PDF A6 a mano y QR en vector.
const test = require('node:test');
const assert = require('node:assert/strict');
const qrcode = require('../assets/vendor/qrcode-generator-2.0.4.js');
const { A6, matrizQR, tramosQR, cadenaPDF, lineasNombre, pdfMesaA6, nombreArchivo } = require('../business/kit-qr.js');

const URL_QR = 'https://yumlist.app/r/11111111-1111-4111-8111-111111111111?o=qr';
function matriz() { const q = qrcode(0, 'M'); q.addData(URL_QR); q.make(); return matrizQR(q); }
const medir = (f, t, s) => s.length * t * (f === 'serif' ? 0.45 : 0.5);   // aproximado: basta para probar

test('los tramos cubren exactamente los módulos negros', () => {
  const m = matriz();
  const negros = m.flat().filter(Boolean).length;
  const tramos = tramosQR(m);
  assert.equal(tramos.reduce((a, [, , l]) => a + l, 0), negros);
  assert.ok(tramos.length < negros, 'menos rectángulos que módulos');
});

test('texto PDF: acentos en WinAnsi, paréntesis escapados, lo raro como ?', () => {
  assert.equal(cadenaPDF('Can Ñam (Gràcia)'), '(Can \\321am \\(Gr\\340cia\\))');
  assert.equal(cadenaPDF('Bar 🍕'), '(Bar ?)');
  assert.equal(cadenaPDF('L·l'), '(L\\267l)');
  assert.match(cadenaPDF('a\\b'), /^\(a\\\\b\)$/);
});

test('nombre largo: dos líneas como mucho', () => {
  const l = lineasNombre('Restaurante Casa Marieta de la Barceloneta y del Born', 200, s => s.length * 10);
  assert.equal(l.length, 2);
  assert.deepEqual(lineasNombre('', 200, s => 0), []);
});

test('PDF A6 válido: tamaño, textos, QR en vector y xref exacto', () => {
  const pdf = pdfMesaA6({ nombre: 'Casa Marieta', matriz: matriz(), medir });
  assert.ok(pdf.startsWith('%PDF-1.4'));
  assert.ok(pdf.trimEnd().endsWith('%%EOF'));
  assert.match(pdf, new RegExp(`/MediaBox \\[0 0 ${A6.w.toFixed(2)} ${A6.h.toFixed(2)}\\]`));
  assert.ok(pdf.includes('(Escanea para ver la carta) Tj'));
  assert.ok(pdf.includes('(Casa Marieta) Tj'));
  assert.ok(/[0-9.]+ [0-9.]+ [0-9.]+ [0-9.]+ re/.test(pdf), 'rectángulos del QR');
  assert.ok(!/[^\x09\x0a\x0d\x20-\x7e]/.test(pdf), 'todo ASCII');
  // Cada entrada del xref apunta al principio de su objeto.
  const xref = +pdf.match(/startxref\n(\d+)/)[1];
  assert.ok(pdf.slice(xref).startsWith('xref'));
  const offs = [...pdf.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map(m => +m[1]);
  offs.forEach((o, i) => assert.ok(pdf.slice(o).startsWith(`${i + 1} 0 obj`), `objeto ${i + 1}`));
  // /Length del contenido = bytes reales del stream.
  const len = +pdf.match(/<< \/Length (\d+) >>\nstream\n/)[1];
  const ini = pdf.indexOf('stream\n') + 7;
  assert.equal(pdf.indexOf('\nendstream'), ini + len);
});

test('nombre de archivo', () => {
  assert.equal(nombreArchivo('Casa Marieta'), 'casa-marieta');
  assert.equal(nombreArchivo("L'Àvia Pepa & Cía."), 'l-avia-pepa-cia');
  assert.equal(nombreArchivo(''), 'carta');
});
