// business/qr-shared.js — generación del QR de la carta pública, compartida entre
// carta.html y onboarding-final.html. Si cambia el formato (pendiente: GIF -> SVG/PNG
// para imprenta) o la librería, se toca aquí una sola vez.
//
// Requiere, en este orden, cargados antes en la página:
//   1. /assets/vendor/qrcode-generator-2.0.4.js (define `qrcode`)
//   2. business-auth.js (define `esc()`)
//   3. /origen-shared.js (enlaces con ?o=…)

// La URL nunca lleva el nombre del restaurante, solo business_accounts.id — es lo
// único que no cambia nunca, aunque el restaurante se renombre. El QR impreso en
// las mesas depende de que esto no se toque jamás.
function publicMenuUrl(businessId) {
  return `https://yumlist.app/r/${businessId}`;
}

// Copiado: un aviso pequeño. Si el navegador no deja copiar, un diálogo con el
// enlace ya seleccionado para copiarlo a mano (avisar/dialogo, business-auth.js).
function copyPublicLink(businessId) {
  const url = enlaceConOrigen(publicMenuUrl(businessId), 'link');
  const aMano = () => dialogo({
    titulo: 'Copia el enlace',
    texto: 'Tu navegador no nos deja copiarlo. Mantén pulsado el enlace (o pulsa Ctrl+C) para copiarlo.',
    campo: { etiqueta: 'Enlace de tu carta', valor: url, soloLectura: true },
    aceptar: 'Hecho', cancelar: null,
  });
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(url).then(() => avisar('Enlace copiado', 'ok'), aMano);
  } else {
    aMano();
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
    avisar('No se pudo preparar el código QR. Recarga la página y vuelve a intentarlo; si sigue sin funcionar, escríbenos a hola@yumlist.app.', 'error');
    return;
  }
  try {
    const qr = qrcode(0, 'M'); // 0 = detecta automáticamente el tamaño necesario; M = corrección de errores media
    // Los QR que se descargan desde ahora llevan ?o=qr; los ya impresos siguen
    // funcionando igual (misma dirección, sin origen).
    qr.addData(enlaceConOrigen(publicMenuUrl(businessId), 'qr'));
    qr.make();
    const link = document.createElement('a');
    link.download = `yumlist-qr-${businessId}.gif`; // qrcode-generator produce GIF (sin canvas), no PNG — perfecto para blanco y negro, sin pérdida
    link.href = qr.createDataURL(10, 4);
    link.click();
    marcaQrDescargado(businessId);
  } catch (e) {
    console.error('[qr]', e);
    avisar('No se pudo generar el QR. Recarga la página y vuelve a intentarlo.', 'error');
  }
}

// ── Compartir la carta (D15) ────────────────────────────────────────────────
// WhatsApp abre wa.me con el mensaje ya escrito; Instagram no deja publicar desde
// la web, así que se copia el enlace y se explica dónde pegarlo. Cada opción lleva
// su origen (?o=wa / ig / link) para saber en Métricas de dónde vienen las visitas.
function abrirCompartir(businessId, nombre) {
  const base = publicMenuUrl(businessId);
  const url = o => enlaceConOrigen(base, o);
  const texto = `Mira la carta de ${nombre || 'nuestro restaurante'}: ${url('wa')}`;
  const d = document.createElement('dialog');
  d.className = 'ui-dialog compartir';
  d.setAttribute('aria-labelledby', 'compartir-titulo');
  d.innerHTML = `
    <h2 class="ui-h3" id="compartir-titulo">Compartir tu carta</h2>
    <p class="ui-small">Así tus clientes la tienen a mano. En Métricas verás de dónde llegan las visitas.</p>
    <div class="compartir-opciones">
      <a class="ui-btn ui-btn-block" href="https://wa.me/?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener" data-cerrar>WhatsApp</a>
      <button type="button" class="ui-btn ui-btn-block" data-copiar="ig">Instagram</button>
      <button type="button" class="ui-btn ui-btn-block" data-copiar="link">Copiar enlace</button>
      ${navigator.share ? '<button type="button" class="ui-btn ui-btn-block ui-btn-quiet" data-nativo>Otras apps…</button>' : ''}
    </div>
    <div class="ui-msg" id="compartir-msg" aria-live="polite"></div>
    <div class="ui-dialog-acciones"><button type="button" class="ui-btn ui-btn-quiet" data-cerrar>Cerrar</button></div>`;
  document.body.appendChild(d);
  const msg = d.querySelector('#compartir-msg');
  const copiar = async (enlace, ok) => {
    try {
      await navigator.clipboard.writeText(enlace);
      mensajeGuardar(msg, ok, 'ok');
    } catch (_) {
      // Sin portapapeles: el enlace, seleccionable, para copiarlo a mano.
      msg.className = 'ui-msg';
      msg.innerHTML = `Cópialo a mano: <input class="ui-input" readonly value="${esc(enlace)}" aria-label="Enlace de tu carta" style="margin-top:var(--s2)">`;
      msg.querySelector('input').select();
    }
  };
  d.addEventListener('click', e => {
    const b = e.target.closest('[data-copiar],[data-nativo],[data-cerrar]');
    if (!b) return;
    if (b.dataset.copiar === 'ig') copiar(url('ig'), 'Enlace copiado. Pégalo en tu biografía de Instagram o en una historia con el sticker «Enlace».');
    else if (b.dataset.copiar === 'link') copiar(url('link'), 'Enlace copiado.');
    else if (b.hasAttribute('data-nativo')) navigator.share({ title: nombre || 'Carta', text: `Mira la carta de ${nombre || 'nuestro restaurante'}`, url: url('link') }).catch(() => {});
    else if (b.hasAttribute('data-cerrar')) setTimeout(() => d.close(), 0);
  });
  d.addEventListener('close', () => d.remove());
  d.showModal();
  d.querySelector('.compartir-opciones .ui-btn').focus();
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
      ${verificado
        ? `<button type="button" class="ui-btn" data-compartir>Compartir carta</button>`
        : `<button type="button" class="ui-btn" onclick="copyPublicLink('${businessId}')">Copiar enlace</button>`}
      <button type="button" class="ui-btn ui-btn-primary" onclick="downloadQR('${businessId}')">Descargar QR</button>
    </div>
  `;
  const compartir = el.querySelector('[data-compartir]');
  if (compartir) compartir.addEventListener('click', () => abrirCompartir(businessId, opts && opts.nombre));
}
