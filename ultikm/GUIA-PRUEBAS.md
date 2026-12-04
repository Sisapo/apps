# Guía de pruebas · Ultikm 1.0.0

Unos 20 minutos. Al terminar, pulsa **Copiar informe de prueba** (sección *Datos*), pega el texto en tu mensaje y completa las tres últimas líneas.

Usa la **ruta de ejemplo** (datos ficticios). Si pruebas con paquetes reales, borra la ruta al acabar con **Vaciar ruta**.

## 1. Instalación, aviso y permisos

- [ ] Abro la app (web en Chrome o Safari, o el APK en Android) y aparece el aviso «Antes de empezar». Lo acepto y no vuelve a salir.
- [ ] Al pie se ven los enlaces a Privacidad, Aviso legal, Condiciones y Licencias, y se abren bien.
- [ ] En **Base y ajustes → Dar permisos de cámara y GPS** salen concedidos los dos.

## 2. Base de salida y vuelta

- [ ] Aparece «Mi base» sin dirección. Le pongo nombre y dirección.
- [ ] **Añadir base** crea otra; en «Vuelta a» elijo una distinta y la línea de abajo lo refleja.

## 3. Escanear etiquetas

- [ ] **Escanear** lee el código de envío.
- [ ] La app propone calle y número. Anoto cuántas acierta de 10.
- [ ] No aparece ningún nombre de destinatario.
- [ ] Un código repetido avisa; dos bultos a la misma dirección se juntan («2 bultos»).
- [ ] **Foto** también funciona.

## 4. Ruta normal

- [ ] **Cargar ruta de ejemplo** → crea la «Base de ejemplo» y 22 paradas con 23 bultos.
- [ ] **Localizar direcciones** → casi todas pasan a «localizada».
- [ ] **Optimizar orden** → el orden tiene sentido.
- [ ] **Generar tramos** → cada enlace abre Google Maps con las paradas en orden, saliendo y volviendo a la base.
- [ ] Pruebo **A pie** y **Vehículo**.

## 5. Citas con horario

- [ ] **Añadir cita con horario** (por ejemplo, una recogida de 10:00 a 10:30) con su dirección o «Estoy aquí (GPS)».
- [ ] La marco **Hoy** y pulso **Optimizar orden**: aparece en su sitio con «Llegada ≈ hh:mm» y el margen.
- [ ] Con una hora de salida muy tardía, avisa en rojo.

## 6. Día con mucha carga

- [ ] Cada parada muestra su prioridad (**Urgente**, **Con firma**, **Sin firma**, **Paso**) y cambia al tocarla.
- [ ] Con una **hora límite de vuelta** que no da para todo, los urgentes se quedan y lo demás pasa a «Para otro día» por zonas completas.
- [ ] En **Zonas de hoy**, «Hoy sí, todo» y «Solo urgentes» se respetan.
- [ ] «Seguir mi recorrido habitual» y las flechas ordenan las zonas; **Reiniciar orden de zonas** vuelve al orden actual.
- [ ] Un **Punto de paso** obliga a Google Maps a pasar por ese camino.

## 7. Diseminados y lugares guardados

- [ ] Una calle que no sale en el mapa queda «aproximada (pueblo)».
- [ ] **Elegir en el mapa** (o GPS en la puerta) fija el punto; con «Ver satélite» se ven las casas.
- [ ] El punto aparece en **Lugares guardados** y otro día se localiza solo. **Copiar lugares / Pegar lugares** funciona.

## 8. Privacidad y datos

- [ ] **Base y ajustes → Borrar paradas automáticamente**: con «1 día», al abrir la app al día siguiente las paradas antiguas ya no están.
- [ ] **Borrar todos mis datos** (dos pulsaciones) deja la app como recién instalada y vuelve a salir el aviso.
- [ ] Sin cobertura (modo avión), la app se abre y la lista se ve.

## Qué contar en el informe

- Modelo de móvil y si leyó bien los códigos.
- Cuántas direcciones acertó leyendo la etiqueta.
- Si las horas estimadas se parecen a las reales (y qué velocidad media pusiste).
- Lo que no entendiste o te sobró.
