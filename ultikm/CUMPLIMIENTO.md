# Cumplimiento legal y de privacidad · Ultikm 1.0.0

Revisión: 4 de diciembre de 2026. Esto no es asesoramiento jurídico: antes de vender, que lo revise un abogado.

## Lo que ya cumple la app

| Requisito | Norma | Cómo se cumple |
|---|---|---|
| Minimización de datos | Art. 5.1.c RGPD | Solo guarda código de envío, dirección y nota. El OCR descarta el nombre; la foto no se guarda |
| Limitación del plazo de conservación | Art. 5.1.e RGPD | Las paradas se borran solas a los 1, 7 o 30 días (7 por defecto) |
| Protección de datos desde el diseño y por defecto | Art. 25 RGPD | Sin servidor ni cuentas; todo queda en el dispositivo; las coordenadas sustituyen a la dirección al abrir Google Maps |
| Información al interesado | Arts. 13 RGPD y 11 LOPDGDD | Aviso inicial por capas y política de privacidad completa |
| Derechos de acceso, portabilidad y supresión | Arts. 15, 17 y 20 RGPD | «Copiar lista (CSV)», «Editar» y «Borrar todos mis datos» |
| Transferencias internacionales | Arts. 44-45 RGPD | Reino Unido: Decisión (UE) 2025/2574. EE. UU.: Marco de Privacidad, Decisión (UE) 2023/1795 |
| Almacenamiento en el dispositivo sin consentimiento | Art. 22.2 LSSI-CE | Solo almacenamiento técnico imprescindible; sin cookies de terceros, analítica ni publicidad |
| Información general del prestador | Art. 10 LSSI-CE | Aviso legal (faltan tus datos: ver abajo) |
| Seguridad | Art. 32 RGPD | HTTPS, política de seguridad de contenidos (CSP), librerías alojadas con la app y no en servidores ajenos, copia de seguridad de Android desactivada |
| Licencias de terceros | Licencias Apache 2.0, BSD, OFL, ODbL y CC BY 4.0 | Página de licencias y atribuciones visibles en el mapa y al pie |
| Independencia de marcas | Ley 17/2001 de Marcas | Sin nombres, logotipos ni colores de operadores postales; aviso de no afiliación |
| Proveedor de mapas cambiable sin actualizar | Política de uso de Nominatim | `config.json` remoto |

## Lo que tienes que hacer tú antes de vender

1. **Rellenar `legal-datos.js`**: titular, NIF, domicilio y correo (y datos registrales si creas sociedad). Se actualizan solos todos los textos.
2. **Marca**: el 4 de diciembre de 2026 no aparecía ninguna marca «Ultikm» en TMview (incluye OEPM y EUIPO). Solicítala en la sede electrónica de la OEPM (clases 9 y 42; tasa de unos 150 € la primera clase). El nombre de la app se cambia solo en `legal-datos.js`; además, en `manifest.webmanifest` y `movil/capacitor.config.json`.
3. **Propiedad intelectual**: inscribe el programa en el Registro de la Propiedad Intelectual y guarda una copia fechada del código.
4. **Repositorio**: la app vive ahora en la carpeta `ultikm/` del repositorio `apps`, sin el historial antiguo. El repositorio antiguo `ruta-reparto` (con las versiones antiguas y tus rutas de prueba) solo deja de verse si lo **borras** tú en GitHub → Settings → Danger zone. `apps` es público: cualquiera puede leer el código. Para vender, pasa el código a un repositorio privado y aloja la web en un dominio propio.
5. **Proveedor de mapas**: la búsqueda pública de OpenStreetMap solo admite uso moderado (1 consulta por segundo en total). Con muchos usuarios de pago, contrata un proveedor compatible con Nominatim y ponlo en `config.json`.
6. **Contrato con empresas cliente**: mientras la app no tenga servidor, no eres encargado del tratamiento. Si más adelante añades sincronización en la nube, necesitarás un contrato de encargo (art. 28 RGPD) y un registro de actividades (art. 30).
7. **Google Play**:
   - Cuenta de desarrollador (pago único de 25 USD) y verificación de identidad. Con cuenta personal nueva: prueba cerrada con 12 personas durante 14 días seguidos antes de publicar.
   - URL de la política de privacidad: `https://sisapo.github.io/apps/ultikm/privacidad.html` (o la de tu dominio).
   - Formulario de **Seguridad de los datos** (propuesta, revísala): *Dirección* → recogida, no compartida, tratada de forma efímera, obligatoria, para la funcionalidad de la app; *Ubicación* → no recogida (se queda en el dispositivo); *Fotos* → no recogidas; datos cifrados en tránsito: sí; el usuario puede pedir que se borren: sí (desde la app).
   - Permisos declarados: cámara y ubicación, solo en primer plano.
8. **App Store (iPhone)**: necesita un Mac con Xcode y la cuenta Apple Developer (99 USD al año). El mismo proyecto de `movil/` sirve añadiendo `npx cap add ios`.
9. **Facturación y fiscalidad**: alta en Hacienda (modelo 036/037) y en el RETA si vendes como autónomo; las tiendas cobran al cliente y te liquidan, pero tú facturas tus ingresos.
10. **Si sigues trabajando en una empresa de reparto**: no ofrezcas la app por canales internos ni uses datos o sistemas de esa empresa; revisa tu contrato antes de venderla.
