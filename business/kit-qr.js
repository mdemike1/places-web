// business/kit-qr.js — Kit del QR para imprimir (D9 + A24): PNG grande y tarjeta de
// mesa en PDF A6. Sin librerías nuevas: el QR sale de qrcode-generator
// (/assets/vendor, con SRI) y el PDF se escribe a mano.
//
// El PDF usa las fuentes estándar de PDF (Helvetica y Times-Roman): las tiene
// cualquier lector y no hay que incrustarlas. El QR va en vector (un rectángulo
// por tramo de módulos negros), así se imprime nítido a cualquier tamaño.
//
// Lo que no toca el navegador (matriz, PDF, texto) se prueba en tests/kit-qr.test.js.

const MM = 72 / 25.4;                       // puntos PDF por milímetro
const A6 = { w: 105 * MM, h: 148 * MM };    // 297,6 × 419,5 pt
const ZONA_TRANQUILA = 4;                   // módulos en blanco alrededor (lo pide el estándar)

// Matriz del QR (true = negro) a partir de un objeto de qrcode-generator.
function matrizQR(qr) {
  const n = qr.getModuleCount();
  const m = [];
  for (let f = 0; f < n; f++) {
    const fila = [];
    for (let c = 0; c < n; c++) fila.push(qr.isDark(f, c));
    m.push(fila);
  }
  return m;
}

// Tramos horizontales de módulos negros: [fila, columna, largo]. Menos rectángulos
// que uno por módulo, mismo dibujo.
function tramosQR(matriz) {
  const out = [];
  matriz.forEach((fila, f) => {
    let c = 0;
    while (c < fila.length) {
      if (!fila[c]) { c++; continue; }
      const ini = c;
      while (c < fila.length && fila[c]) c++;
      out.push([f, ini, c - ini]);
    }
  });
  return out;
}

// Texto para una cadena PDF con WinAnsiEncoding: letras con acento, ñ, ç, ·, €, comillas…
// Lo que no existe en esa tabla (emojis, otros alfabetos) se cambia por "?". Todo
// queda en ASCII con escapes octales, así las posiciones del xref son exactas.
const WIN_ANSI_EXTRA = { 0x20AC: 0x80, 0x201A: 0x82, 0x201E: 0x84, 0x2026: 0x85, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97 };
function cadenaPDF(texto) {
  let out = '';
  for (const ch of String(texto ?? '')) {
    const cp = ch.codePointAt(0);
    let b = cp < 0x80 ? cp : (cp >= 0xA0 && cp <= 0xFF ? cp : WIN_ANSI_EXTRA[cp]);
    if (b == null || b < 0x20) b = 0x3F;   // "?"
    if (b === 0x28 || b === 0x29 || b === 0x5C) out += '\\' + String.fromCharCode(b);
    else if (b < 0x80) out += String.fromCharCode(b);
    else out += '\\' + b.toString(8).padStart(3, '0');
  }
  return '(' + out + ')';
}

// Parte el nombre en como mucho 2 líneas que quepan en `ancho` (medir: texto → pt).
function lineasNombre(nombre, ancho, medir) {
  const palabras = String(nombre || '').trim().split(/\s+/).filter(Boolean);
  if (!palabras.length) return [];
  const lineas = [];
  let actual = '';
  for (const p of palabras) {
    const prueba = actual ? actual + ' ' + p : p;
    if (!actual || medir(prueba) <= ancho) actual = prueba;
    else { lineas.push(actual); actual = p; }
  }
  lineas.push(actual);
  if (lineas.length <= 2) return lineas;
  return [lineas[0], lineas.slice(1).join(' ')];   // la segunda se reduce de tamaño al pintarla
}

// Tarjeta de mesa A6. opciones: { nombre, matriz, medir(fuente, tamaño, texto) → ancho en pt }.
// fuente: 'serif' (Times-Roman) o 'sans' (Helvetica).
function pdfMesaA6({ nombre, matriz, medir }) {
  const W = A6.w, H = A6.h, margen = 10 * MM, anchoUtil = W - 2 * margen;
  const ops = [];
  const centrado = (fuente, tam, texto, y) => {
    const ancho = medir(fuente, tam, texto);
    const x = (W - ancho) / 2;
    ops.push(`BT /${fuente === 'serif' ? 'F2' : 'F1'} ${tam.toFixed(2)} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${cadenaPDF(texto)} Tj ET`);
  };
  // Tamaño del nombre: de 22 pt hacia abajo hasta que quepa (mínimo 12 pt).
  const tamNombre = texto => {
    let t = 22;
    while (t > 12 && medir('serif', t, texto) > anchoUtil) t -= 0.5;
    return t;
  };

  ops.push('1 1 1 rg 0 0 ' + W.toFixed(2) + ' ' + H.toFixed(2) + ' re f');   // fondo blanco
  ops.push('0.118 0.110 0.102 rg');                                          // texto casi negro (#1E1C1A)

  // Nombre arriba (1 o 2 líneas)
  const lineas = lineasNombre(nombre, anchoUtil, t => medir('serif', 22, t));
  let y = H - margen - 20;
  for (const l of lineas) {
    const t = tamNombre(l);
    centrado('serif', t, l, y);
    y -= t * 1.15;
  }

  // QR en vector, centrado: 72 mm de lado contando la zona tranquila
  const n = matriz.length;
  const ladoTotal = 72 * MM;
  const modulo = ladoTotal / (n + 2 * ZONA_TRANQUILA);
  const x0 = (W - ladoTotal) / 2 + ZONA_TRANQUILA * modulo;
  const yTopQR = Math.min(y - 4 * MM, H - margen - 62);                     // debajo del nombre
  const y0 = yTopQR - ZONA_TRANQUILA * modulo;                               // borde superior de los módulos
  ops.push('0 0 0 rg');
  for (const [f, c, largo] of tramosQR(matriz)) {
    const rx = x0 + c * modulo, ry = y0 - (f + 1) * modulo;
    ops.push(`${rx.toFixed(3)} ${ry.toFixed(3)} ${(largo * modulo).toFixed(3)} ${modulo.toFixed(3)} re`);
  }
  ops.push('f');

  // Llamada a la acción debajo del QR
  const yQRabajo = yTopQR - ladoTotal;
  ops.push('0.118 0.110 0.102 rg');
  centrado('sans', 13, 'Escanea para ver la carta', yQRabajo - 8 * MM);

  // Marca yumlist abajo: los dos círculos del logo y el nombre
  const yMarca = margen + 2;
  const anchoMarca = 16 + medir('serif', 12, 'yumlist');
  const xm = (W - anchoMarca) / 2;
  const circulo = (cx, cy, r) => {
    const k = 0.5523 * r;
    return `${(cx + r).toFixed(2)} ${cy.toFixed(2)} m ${(cx + r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx + k).toFixed(2)} ${(cy + r).toFixed(2)} ${cx.toFixed(2)} ${(cy + r).toFixed(2)} c ` +
      `${(cx - k).toFixed(2)} ${(cy + r).toFixed(2)} ${(cx - r).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx - r).toFixed(2)} ${cy.toFixed(2)} c ` +
      `${(cx - r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx - k).toFixed(2)} ${(cy - r).toFixed(2)} ${cx.toFixed(2)} ${(cy - r).toFixed(2)} c ` +
      `${(cx + k).toFixed(2)} ${(cy - r).toFixed(2)} ${(cx + r).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx + r).toFixed(2)} ${cy.toFixed(2)} c`;
  };
  ops.push('0.769 0.384 0.176 rg ' + circulo(xm + 4.5, yMarca + 3.5, 4.5) + ' f');              // #C4622D
  ops.push('0.4 w 0.118 0.110 0.102 RG ' + circulo(xm + 8.5, yMarca + 3.5, 4.5) + ' S');
  ops.push('0.118 0.110 0.102 rg');
  ops.push(`BT /F2 12 Tf ${(xm + 16).toFixed(2)} ${(yMarca + 0.5).toFixed(2)} Td ${cadenaPDF('yumlist')} Tj ET`);

  const contenido = ops.join('\n');
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W.toFixed(2)} ${H.toFixed(2)}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>',
    `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
    `<< /Title ${cadenaPDF('QR de la carta — ' + (nombre || 'yumlist'))} /Creator (yumlist) >>`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objetos.forEach((o, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return pdf;
}

// Nombre de archivo a partir del nombre del restaurante: "casa-marieta".
function nombreArchivo(nombre) {
  const s = String(nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return s || 'carta';
}

// ── Solo en el navegador ──────────────────────────────────────────────────────

// Medidas de texto con fuentes de métricas iguales a las estándar de PDF (Arial y
// Liberation Sans ≈ Helvetica; Times New Roman y Liberation Serif ≈ Times-Roman),
// para centrar el texto. En un dispositivo sin ellas, el centrado puede moverse un
// pelo; el texto y el QR salen igual.
function medidorTexto() {
  const ctx = document.createElement('canvas').getContext('2d');
  const familias = { sans: 'Arial, "Liberation Sans", Helvetica, sans-serif', serif: '"Times New Roman", "Liberation Serif", Times, serif' };
  return (fuente, tam, texto) => {
    ctx.font = `${tam}px ${familias[fuente]}`;
    return ctx.measureText(texto).width;
  };
}

function descargarBlob(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// PNG de `lado` px (2048 por defecto), módulos enteros y nítidos, con zona tranquila.
function pngQR(matriz, lado = 2048) {
  const n = matriz.length;
  const modulo = Math.floor(lado / (n + 2 * ZONA_TRANQUILA));
  const margen = Math.floor((lado - modulo * n) / 2);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = lado;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, lado, lado);
  ctx.fillStyle = '#000';
  for (const [f, c, largo] of tramosQR(matriz)) ctx.fillRect(margen + c * modulo, margen + f * modulo, largo * modulo, modulo);
  return new Promise(res => canvas.toBlob(res, 'image/png'));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { A6, MM, ZONA_TRANQUILA, matrizQR, tramosQR, cadenaPDF, lineasNombre, pdfMesaA6, nombreArchivo };
}
