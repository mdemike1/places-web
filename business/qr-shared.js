// business/qr-shared.js — generación del QR de la carta pública, compartida entre
// carta.html y onboarding-final.html. Si cambia el formato (pendiente: GIF -> SVG/PNG
// para imprenta) o la librería, se toca aquí una sola vez.
//
// Requiere, en este orden, cargados antes en la página:
//   1. /assets/vendor/qrcode-generator-2.0.4.js (define `qrcode`)
//   2. business-auth.js (define `esc()`)

// La URL nunca lleva el nombre del restaurante, solo business_accounts.id — es lo
// único que no cambia nunca, aunque el restaurante se renombre. El QR impreso en
// las mesas depende de que esto no se toque jamás.
function publicMenuUrl(businessId) {
  return `https://yumlist.app/r/${businessId}`;
}

function copyPublicLink(businessId) {
  const url = publicMenuUrl(businessId);
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(url).then(
      () => alert('Enlace copiado.'),
      () => prompt('Copia el enlace manualmente:', url)
    );
  } else {
    prompt('Copia el enlace manualmente:', url);
  }
}

// "QR descargado" se recuerda en este navegador (no hay columna para ello): lo usa
// el panel de inicio para no seguir pidiéndolo. En otro dispositivo se volverá a
// sugerir una vez; descargarlo dos veces no hace daño.
function qrDescargadoKey(businessId) { return `yumlist_qr_descargado_${businessId}`; }
function marcaQrDescargado(businessId) { try { localStorage.setItem(qrDescargadoKey(businessId), '1'); } catch (_) {} }
function qrDescargado(businessId) { try { return localStorage.getItem(qrDescargadoKey(businessId)) === '1'; } catch (_) { return false; } }

function downloadQR(businessId) {
  // Comprobación explícita: si la librería del QR (/assets/vendor) no ha llegado a
  // cargar, esto evita un error mudo en consola y le dice al dueño qué hacer.
  if (typeof qrcode === 'undefined') {
    alert('No se pudo preparar el código QR. Recarga la página y vuelve a intentarlo; si sigue sin funcionar, escríbenos a hola@yumlist.app.');
    return;
  }
  try {
    const qr = qrcode(0, 'M'); // 0 = detecta automáticamente el tamaño necesario; M = corrección de errores media
    qr.addData(publicMenuUrl(businessId));
    qr.make();
    const link = document.createElement('a');
    link.download = `yumlist-qr-${businessId}.gif`; // qrcode-generator produce GIF (sin canvas), no PNG — perfecto para blanco y negro, sin pérdida
    link.href = qr.createDataURL(10, 4);
    link.click();
    marcaQrDescargado(businessId);
  } catch (e) {
    alert('No se pudo generar el QR: ' + e.message);
  }
}

// Pinta la tarjeta de enlace + botones dentro del contenedor dado. Cada página
// decide dónde montarla — solo necesita un <div id="..."></div> vacío.
//
// opts.verificado: hasta que verificamos el restaurante, la carta pública no se
// abre (enseña "Esta carta se activará…"). El QR se puede descargar ya, pero no se
// le dice que lo imprima todavía.
function renderPublicLinkCard(containerId, businessId, opts) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const verificado = !opts || opts.verificado !== false;
  const url = publicMenuUrl(businessId);
  const hint = verificado
    ? 'Compártelo o descarga el QR para las mesas. No cambia nunca, aunque renombres el restaurante — pégalo en la mesa con confianza.'
    : 'Ya puedes descargar el QR, pero funcionará cuando verifiquemos tu restaurante (normalmente en menos de 48 horas). Te avisaremos por email: espera a ese aviso para imprimirlo.';
  el.innerHTML = `
    <div>
      <div class="public-link-label">${verificado ? 'Tu página pública' : 'Tu página pública · se activa al verificarte'}</div>
      <div class="public-link-url">${esc(url.replace('https://', ''))}</div>
      <div class="public-link-hint${verificado ? ' es-verificado' : ''}">${hint}</div>
    </div>
    <div class="public-link-actions">
      <button type="button" class="ui-btn" onclick="copyPublicLink('${businessId}')">Copiar enlace</button>
      <button type="button" class="ui-btn ui-btn-primary" onclick="downloadQR('${businessId}')">Descargar QR</button>
    </div>
  `;
}
