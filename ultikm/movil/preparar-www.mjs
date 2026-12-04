// Copia la app web (carpeta superior) a movil/www para empaquetarla. No copia documentación ni datos de prueba.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
const src = new URL('../', import.meta.url).pathname, dst = new URL('./www/', import.meta.url).pathname;
rmSync(dst, { recursive: true, force: true }); mkdirSync(dst, { recursive: true });
for (const f of ['index.html', 'manifest.webmanifest', 'legal-datos.js', 'privacidad.html', 'aviso-legal.html',
  'condiciones.html', 'licencias.html', 'icons', 'vendor']) cpSync(src + f, dst + f, { recursive: true });
console.log('www preparada');
