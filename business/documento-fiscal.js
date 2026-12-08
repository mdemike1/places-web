// business/documento-fiscal.js — CIF, NIF y NIE con su letra o dígito de control.
//
// En el registro se pedía "CIF / NIF" pero solo se aceptaba un CIF: un autónomo
// (NIF = DNI con letra) o un extranjero residente (NIE) no podía darse de alta.
//
// Sin dependencias: en el navegador quedan como funciones globales y en Node se
// exportan para los tests (tests/documento-fiscal.test.js).

const LETRAS_DNI = 'TRWAGMYFPDXBNJZSQVHLCKE';

/** Mayúsculas y sin espacios, guiones ni puntos: "b-1234567 4" → "B12345674". */
function normalizarDocumentoFiscal(valor) {
  return String(valor ?? '').toUpperCase().replace(/[\s.\-]/g, '');
}

function letraNif(numero) {
  return LETRAS_DNI[Number(numero) % 23];
}

// Dígito de control del CIF a partir de sus 7 cifras centrales.
function controlCif(siete) {
  let pares = 0, impares = 0;
  for (let i = 0; i < 7; i++) {
    const d = Number(siete[i]);
    if (i % 2 === 1) pares += d;
    else { const doble = d * 2; impares += Math.floor(doble / 10) + (doble % 10); }
  }
  const digito = (10 - ((pares + impares) % 10)) % 10;
  return { digito: String(digito), letra: 'JABCDEFGHI'[digito] };
}

/**
 * { tipo: 'CIF' | 'NIF' | 'NIE' | null, valido: boolean } del valor ya normalizado
 * o sin normalizar. tipo null = no tiene la forma de ninguno de los tres.
 */
function analizarDocumentoFiscal(valor) {
  const v = normalizarDocumentoFiscal(valor);

  if (/^\d{8}[A-Z]$/.test(v)) {
    return { tipo: 'NIF', valido: letraNif(v.slice(0, 8)) === v[8] };
  }
  if (/^[XYZ]\d{7}[A-Z]$/.test(v)) {
    const numero = 'XYZ'.indexOf(v[0]) + v.slice(1, 8);
    return { tipo: 'NIE', valido: letraNif(numero) === v[8] };
  }
  if (/^[ABCDEFGHJKLMNPQRSUVW]\d{7}[0-9A-J]$/.test(v)) {
    const { digito, letra } = controlCif(v.slice(1, 8));
    const ultimo = v[8];
    // Según la letra inicial, el control es siempre letra, siempre cifra o cualquiera.
    const soloLetra = 'KLMNPQRSW'.includes(v[0]);
    const soloCifra = 'ABEH'.includes(v[0]);
    const valido = soloLetra ? ultimo === letra
      : soloCifra ? ultimo === digito
      : (ultimo === letra || ultimo === digito);
    return { tipo: 'CIF', valido };
  }
  return { tipo: null, valido: false };
}

/** Mensaje para el usuario si el documento no vale, o null si es correcto. */
function errorDocumentoFiscal(valor) {
  const v = normalizarDocumentoFiscal(valor);
  if (!v) return 'Escribe el CIF de tu empresa, o tu NIF si eres autónomo.';
  const { tipo, valido } = analizarDocumentoFiscal(v);
  if (!tipo) {
    return 'No reconocemos ese número. Escribe tu CIF (B12345678), tu NIF si eres autónomo (12345678Z) o tu NIE (X1234567L).';
  }
  if (valido) return null;
  if (tipo === 'NIF') return 'Revisa el NIF: la letra no corresponde al número. Cópialo tal como aparece en tu DNI.';
  if (tipo === 'NIE') return 'Revisa el NIE: la letra final no corresponde al número. Cópialo tal como aparece en tu tarjeta de residencia.';
  return 'Revisa el CIF: el último carácter no corresponde a los demás. Cópialo tal como aparece en la tarjeta de identificación fiscal de tu empresa.';
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { normalizarDocumentoFiscal, analizarDocumentoFiscal, errorDocumentoFiscal };
}
