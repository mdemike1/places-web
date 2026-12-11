// business/panel-inicio.js — Qué toca hacer ahora en el panel de inicio ("Lo siguiente").
//
// Una sola tarea, la más importante, en vez de una lista de avisos: lo que más
// ayuda a un restaurante nuevo es saber qué hacer después. Todo se deduce de datos
// que ya existen; la única excepción es "QR descargado", que se recuerda en este
// navegador (marcaQrDescargado, en qr-shared.js).
//
// Sin dependencias: en el navegador quedan como funciones globales y en Node se
// exportan para los tests (tests/panel-inicio.test.js).

// Menos platos que esto y la carta se considera "a medias".
const PLATOS_CARTA_COMPLETA = 5;

/**
 * estado = { status, docEnviado, tieneDescripcion, tieneFotos, tieneHorario, numPlatos, qrDescargado }
 * Devuelve { clave, titulo, texto, accion: { tipo: 'enlace'|'qr'|'copiar'|null, href?, etiqueta? } }
 */
function siguienteTarea(e) {
  const verificado = e.status === 'verified';

  if (e.status === 'rejected') {
    return { clave: 'verificacion-rechazada', titulo: 'Sube otro documento de verificación',
      texto: 'No hemos podido verificar tu restaurante con el documento anterior. Hasta que lo verifiquemos, tu carta y tu perfil no son públicos.',
      accion: { tipo: 'enlace', href: '/business/verificacion', etiqueta: 'Subir otro documento' } };
  }
  if (!verificado && !e.docEnviado) {
    return { clave: 'verificacion', titulo: 'Verifica que el restaurante es tuyo',
      texto: 'Hasta que lo verifiquemos, tu carta y tu perfil no son públicos. Basta con una foto o un PDF de un documento con el CIF o el nombre del titular.',
      accion: { tipo: 'enlace', href: '/business/verificacion', etiqueta: 'Subir documento' } };
  }
  if (!e.tieneDescripcion) {
    return { clave: 'descripcion', titulo: 'Cuenta en dos líneas qué hace especial tu restaurante',
      texto: 'Qué se come, qué ambiente hay, qué te hace distinto. Es lo primero que lee alguien que no te conoce, en tu perfil y en tu carta.',
      accion: { tipo: 'enlace', href: '/business/perfil', etiqueta: 'Escribir la descripción' } };
  }
  if (!e.tieneFotos) {
    return { clave: 'fotos', titulo: 'Sube fotos de tu local',
      texto: 'Son lo primero que ve alguien que no te conoce, en tu perfil y en tu carta. Con luz natural quedan mejor.',
      accion: { tipo: 'enlace', href: '/business/perfil#fotos', etiqueta: 'Subir fotos' } };
  }
  if (!e.tieneHorario) {
    return { clave: 'horario', titulo: 'Pon tu horario',
      texto: 'Así tus clientes ven si estás abierto antes de ir.',
      accion: { tipo: 'enlace', href: '/business/perfil', etiqueta: 'Poner el horario' } };
  }
  if ((e.numPlatos ?? 0) < PLATOS_CARTA_COMPLETA) {
    const n = e.numPlatos ?? 0;
    return { clave: 'carta', titulo: 'Completa tu carta',
      texto: `Tienes ${n} ${n === 1 ? 'plato' : 'platos'}. Añade los principales para que tus clientes vean la carta entera.`,
      accion: { tipo: 'enlace', href: '/business/carta', etiqueta: 'Añadir platos' } };
  }
  if (!verificado) {
    return { clave: 'revision', titulo: 'Estamos revisando tu documento',
      texto: 'Te avisaremos por email, normalmente en menos de 48 horas. Entonces tu carta será pública y podrás imprimir el QR para las mesas.',
      accion: { tipo: null } };
  }
  if (!e.qrDescargado) {
    return { clave: 'qr', titulo: 'Descarga tu código QR',
      texto: 'Tu carta ya está publicada. Imprímelo y ponlo en las mesas: tus clientes la abren sin descargarse nada.',
      accion: { tipo: 'qr', etiqueta: 'Descargar QR' } };
  }
  return { clave: 'listo', titulo: 'Todo listo: comparte tu carta',
    texto: 'Pon el enlace en tu Instagram, en Google o mándalo por WhatsApp. Cuantas más visitas, más datos verás aquí.',
    accion: { tipo: 'copiar', etiqueta: 'Copiar el enlace' } };
}

/** Lista "Tu restaurante, al día": [{ texto, hecho, href }] */
function listaComprobacion(e) {
  const n = e.numPlatos ?? 0;
  const verificado = e.status === 'verified';
  return [
    { texto: e.tieneDescripcion ? 'Descripción' : 'Descripción (sin escribir)', hecho: !!e.tieneDescripcion, href: '/business/perfil' },
    { texto: e.tieneFotos ? 'Fotos del local' : 'Fotos del local (sin subir)', hecho: !!e.tieneFotos, href: '/business/perfil#fotos' },
    { texto: e.tieneHorario ? 'Horario' : 'Horario (sin poner)', hecho: !!e.tieneHorario, href: '/business/perfil' },
    { texto: `Carta con ${n} ${n === 1 ? 'plato' : 'platos'}`, hecho: n >= PLATOS_CARTA_COMPLETA, href: '/business/carta' },
    { texto: verificado ? 'Verificación aprobada'
        : e.status === 'rejected' ? 'Verificación rechazada'
        : e.docEnviado ? 'Verificación en revisión' : 'Verificación pendiente',
      hecho: verificado, href: '/business/verificacion' },
    { texto: 'QR descargado para las mesas', hecho: !!e.qrDescargado, href: '/business/carta' },
  ];
}

/** "Buenos días" / "Buenas tardes" / "Buenas noches" según la hora (0-23). */
function saludo(hora) {
  if (hora >= 6 && hora < 14) return 'Buenos días';
  if (hora >= 14 && hora < 21) return 'Buenas tardes';
  return 'Buenas noches';
}

/** Primer nombre del titular, o null si no hay. */
function nombrePila(nombreCompleto) {
  const n = String(nombreCompleto ?? '').trim().split(/\s+/)[0];
  return n || null;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { siguienteTarea, listaComprobacion, saludo, nombrePila, PLATOS_CARTA_COMPLETA };
}
