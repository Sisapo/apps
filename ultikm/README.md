# Ultikm · rutas de reparto de último kilómetro · 1.0.0

Carpeta de la app dentro del repositorio `apps`. Dirección: https://sisapo.github.io/apps/ultikm/

App para repartidores y empresas de paquetería. Sirve para:

- escanear la etiqueta del paquete y leer el código de envío y la dirección (solo la calle, nunca el nombre),
- juntar los bultos que van a la misma dirección,
- elegir la base de salida y la de vuelta (almacén, nave o delegación),
- encajar citas con horario (recogidas o clientes que solo atienden en una franja),
- priorizar envíos urgentes, con firma y sin firma, y dejar para otro día lo que no cabe antes de la hora límite,
- seguir el recorrido habitual por zonas y pasar por caminos concretos,
- guardar diseminados, caminos y calles que no salen en el mapa,
- ordenar la ruta y abrirla en Google Maps por tramos.

Todo se guarda solo en el dispositivo. No hay servidor ni cuentas.

## Contenido

| Fichero o carpeta | Para qué sirve |
|---|---|
| `index.html` | La app completa |
| `legal-datos.js` | **Hoja de referencia única**: nombre de la app, versión y datos del titular. Al cambiarla se actualizan la app y todos los textos legales |
| `privacidad.html`, `aviso-legal.html`, `condiciones.html`, `licencias.html` | Textos legales (RGPD, LOPDGDD, LSSI-CE, propiedad intelectual y licencias de terceros) |
| `config.json` | Proveedor de búsqueda de direcciones y de mapa. Permite cambiarlo sin publicar otra versión |
| `vendor/` | Librerías de terceros alojadas con la app (lectura de códigos, OCR, mapa y tipografía) y sus licencias |
| `manifest.webmanifest`, `sw.js`, `icons/` | Instalación como app y funcionamiento sin cobertura |
| `movil/` | Empaquetado Android con Capacitor |
| `../.github/workflows/ultikm-android.yml` | Compila el APK y el AAB en GitHub |
| `datos/ruta-demo.csv` | Ruta de ejemplo con datos ficticios |
| `GUIA-PRUEBAS.md` | Pruebas antes de cada versión |
| `CUMPLIMIENTO.md` | Qué cumple la app y qué falta antes de venderla |
| `LICENSE` | Todos los derechos reservados |

## Versión web (GitHub Pages)

La cámara, el GPS y la instalación necesitan **https**. Dirección: https://sisapo.github.io/apps/ultikm/

Al publicar una versión nueva, cambia `version` en `legal-datos.js`, `VERSION` en `sw.js` y `version` en `movil/package.json`.

## App Android

1. En GitHub, repositorio `apps`, pestaña **Actions → Ultikm Android → Run workflow** (también se lanza sola al subir cambios a `ultikm/`).
2. Al terminar (unos 10 minutos), el APK de prueba aparece en **Releases → ultikm-v1.0.0** (`app-debug.apk`) para instalarlo a mano en los móviles de prueba.
3. Para Google Play hace falta una clave de firma propia. Créala una vez en tu ordenador (`keytool -genkeypair -v -keystore subida.jks -keyalg RSA -keysize 2048 -validity 10000 -alias subida`), guárdala en un lugar seguro y añade en **Settings → Secrets and variables → Actions** estos secretos: `ANDROID_KEYSTORE_BASE64` (el fichero en base64), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` y `ANDROID_KEY_PASSWORD`. A partir de ahí, cada ejecución genera también el `.aab` firmado para subir a Play Console.

Identificador de la app: `com.ultikm.rutas` (en `movil/capacitor.config.json`). Cámbialo **antes** de la primera subida a Google Play: después ya no se puede cambiar.

## Clave de Google Maps (opcional)

Sin clave, la app sitúa las direcciones con OpenStreetMap y abre las rutas en Google Maps con enlaces normales, sin coste. Con clave (Maps JavaScript API y Geocoding API, restringida a tu dominio y con presupuesto y alerta de facturación), la localización es más precisa. Cada usuario la pega en **Base y ajustes → Probar clave**.

## Limitaciones conocidas

- Las horas son estimadas: distancia en línea recta con margen para curvas y la velocidad media indicada.
- La lectura de la etiqueta acierta la calle en buena parte de las fotos nítidas; las movidas hay que corregirlas.
- Google Maps admite 9 paradas intermedias por enlace en su app y 3 en el navegador del móvil; por eso la ruta se parte en tramos.
