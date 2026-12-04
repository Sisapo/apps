/* DATOS DEL TITULAR Y DE LA APP: única hoja de referencia.
   Cambia aquí y se actualizan solos la app, la política de privacidad, el aviso legal, las condiciones y las licencias.
   Rellena los campos [PENDIENTE] antes de publicar o vender la app (art. 10 Ley 34/2002, LSSI-CE). */
window.LEGAL = {
  app: 'Ultikm',                          // nombre comercial: sin anterioridades idénticas en TMview (4-12-2026); pendiente de solicitud en la OEPM
  version: '1.0.0',
  fechaTextos: '4 de diciembre de 2026',  // fecha de la última revisión de los textos legales
  titular: '[PENDIENTE: nombre y apellidos o razón social]',
  nif: '[PENDIENTE: NIF]',
  domicilio: '[PENDIENTE: domicilio a efectos de notificaciones]',
  email: '[PENDIENTE: correo de contacto]',
  registro: '',                           // si es sociedad: «Inscrita en el Registro Mercantil de …, tomo, folio, hoja»
  web: 'https://sisapo.github.io/apps/ultikm/',
  configUrl: 'https://sisapo.github.io/apps/ultikm/config.json', // proveedor de mapas cambiable sin actualizar la app
  autoridad: 'Agencia Española de Protección de Datos (www.aepd.es)'
};
/* Rellena en las páginas los elementos con data-legal="campo" */
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-legal]').forEach(el => { const v = window.LEGAL[el.dataset.legal]; if (v != null) el.textContent = v; });
  if (document.querySelector('main > nav')) document.title = document.title.replace(/·[^·]*$/, '· ' + window.LEGAL.app); // páginas legales
  document.querySelectorAll('[data-legal-year]').forEach(el => el.textContent = new Date().getFullYear());
});
