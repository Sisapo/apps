// Añade al AndroidManifest solo los permisos que la app necesita: cámara (leer etiquetas) y ubicación (fijar puntos).
import { readFileSync, writeFileSync } from 'node:fs';
const p = new URL('./android/app/src/main/AndroidManifest.xml', import.meta.url).pathname;
let x = readFileSync(p, 'utf8');
const add = ['<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
  '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
  '<uses-feature android:name="android.hardware.camera" android:required="false" />',
  '<uses-feature android:name="android.hardware.location.gps" android:required="false" />'].filter(l => !x.includes(l));
x = x.replace('</manifest>', '    ' + add.join('\n    ') + '\n</manifest>');
x = x.replace('android:allowBackup="true"', 'android:allowBackup="false"');
writeFileSync(p, x); console.log('permisos añadidos:', add.length);
