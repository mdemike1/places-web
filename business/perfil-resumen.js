// business/perfil-resumen.js — Resumen de una línea de cada bloque de Mi perfil.
// Mi perfil se divide en bloques plegables (Datos, Horario, Fotos, Contacto). Cerrado,
// cada bloque enseña una línea con lo que tiene ("L–D 13–16, 20–23") o lo que le falta,
// para no tener que abrirlo para saberlo. Sin DOM: se prueba en tests/perfil-resumen.test.js.

const DIAS_RESUMEN = [
  ['mon', 'L'], ['tue', 'M'], ['wed', 'X'], ['thu', 'J'], ['fri', 'V'], ['sat', 'S'], ['sun', 'D'],
];

// "13:00" → "13", "13:30" → "13:30"
function horaCorta(hhmm) {
  const [h, m] = String(hhmm || '').split(':');
  if (!h) return '';
  return m && m !== '00' ? `${+h}:${m}` : String(+h);
}

function turnosCortos(dia) {
  if (!dia || !dia.open || !dia.shifts || !dia.shifts.length) return null;   // cerrado
  return [...dia.shifts]
    .sort((a, b) => String(a.open).localeCompare(String(b.open)))
    .map(s => `${horaCorta(s.open)}–${horaCorta(s.close)}`)
    .join(', ');
}

// days: { mon: { open, shifts: [{ open, close }] }, … } (el estado del editor de horario).
// Agrupa los días seguidos con el mismo horario: "L cerrado · M–J 13–16, 20–23:30 · V–D 13–16:30".
function resumenHorario(days) {
  if (!days) return 'Sin horario';
  const grupos = [];
  for (const [clave, letra] of DIAS_RESUMEN) {
    const t = turnosCortos(days[clave]);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.turnos === t) ultimo.hasta = letra;
    else grupos.push({ desde: letra, hasta: letra, turnos: t });
  }
  if (grupos.length === 1 && grupos[0].turnos === null) return 'Cerrado todos los días';
  return grupos
    .map(g => `${g.desde === g.hasta ? g.desde : `${g.desde}–${g.hasta}`} ${g.turnos === null ? 'cerrado' : g.turnos}`)
    .join(' · ');
}

// Cada resumen devuelve { texto, falta }: falta = true si al bloque le falta algo que
// conviene rellenar (se pinta en color de aviso).
function resumenDatos({ nombre, cocina, descripcion }) {
  const partes = [nombre, cocina].map(s => String(s || '').trim()).filter(Boolean);
  if (!String(descripcion || '').trim()) {
    return { texto: partes.length ? `${partes.join(' · ')} · falta la descripción` : 'Falta la descripción', falta: true };
  }
  return { texto: partes.join(' · ') || 'Nombre y descripción', falta: !partes.length };
}

function resumenFotos(n) {
  if (!n) return { texto: 'Sin fotos todavía', falta: true };
  return { texto: `${n} de 3 fotos`, falta: false };
}

function resumenContacto({ telefono, instagram, reservas }) {
  const hay = [
    String(telefono || '').trim() && 'teléfono',
    String(instagram || '').trim() && 'Instagram',
    String(reservas || '').trim() && 'reservas',
  ].filter(Boolean);
  if (!hay.length) return { texto: 'Sin datos de contacto', falta: false };
  const lista = hay.length === 1 ? hay[0] : `${hay.slice(0, -1).join(', ')} y ${hay[hay.length - 1]}`;
  return { texto: lista.charAt(0).toUpperCase() + lista.slice(1), falta: false };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { horaCorta, resumenHorario, resumenDatos, resumenFotos, resumenContacto };
}
