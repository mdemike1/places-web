// telefono-shared.js — El teléfono público de un restaurante como enlace "Llamar".
// Lo usan perfil-publico.html (/n/:id) y carta-publica.html (/r/:id).
//
// El href tel: lleva solo dígitos y, si lo hay, el + inicial: nada de lo que el
// restaurante escribiera además (espacios, guiones, letras, comillas…) acaba en el
// enlace. El número que se ve en la página se pinta aparte, siempre con esc().

// "+34 931 234 567" → "tel:+34931234567". null si no parece un teléfono.
function enlaceTelefono(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const digitos = s.replace(/\D/g, '');
  if (digitos.length < 6 || digitos.length > 15) return null;
  return 'tel:' + (s.startsWith('+') ? '+' : '') + digitos;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { enlaceTelefono };
}
