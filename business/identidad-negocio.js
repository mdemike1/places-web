// business/identidad-negocio.js — La identidad de un restaurante verificado.
//
// Una vez verificado, el nombre, el CIF y la dirección (con su ciudad y coordenadas)
// solo los cambia un admin: si no, un negocio podría pasar a llamarse como otro y
// conservar la insignia "Verificado". La base de datos lo impide en el trigger
// protect_business_fields (error 'verified_identity_locked'); el panel, además, deja
// esos campos en solo lectura y no los envía al guardar, para que el resto del perfil
// (horario, fotos, descripción...) se pueda seguir guardando.
//
// Sin dependencias: en el navegador quedan como funciones globales y en Node se
// exportan para los tests (tests/identidad-negocio.test.js).

// Mismos campos que bloquea protect_business_fields (migración
// 20261206150000_identidad_negocio_verificado en yumlist-app).
const CAMPOS_IDENTIDAD_NEGOCIO = ['restaurant_name', 'cif', 'address', 'city', 'lat', 'lng', 'address_components'];

/** ¿Tiene este negocio la identidad bloqueada? Solo los verificados. */
function identidadBloqueada(account) {
  return !!account && account.status === 'verified';
}

/**
 * Los cambios a enviar sin los campos de identidad si el negocio está verificado.
 * No modifica el objeto recibido.
 */
function sinCamposDeIdentidad(updates, account) {
  if (!identidadBloqueada(account)) return { ...updates };
  const copia = { ...updates };
  for (const campo of CAMPOS_IDENTIDAD_NEGOCIO) delete copia[campo];
  return copia;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CAMPOS_IDENTIDAD_NEGOCIO, identidadBloqueada, sinCamposDeIdentidad };
}
