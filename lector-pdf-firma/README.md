# Lector PDF con firma

App web instalable (PWA) para leer, anotar, editar y firmar PDF. Funciona sin conexión una vez abierta por primera vez.

- Firma electrónica con certificado .p12/.pfx (FNMT): PAdES básica (adbe.pkcs7.detached, SHA-256), añadida como revisión incremental para no invalidar firmas previas.
- Verificación de las firmas existentes (integridad y firma criptográfica).
- Anotaciones, firma manuscrita, edición de texto por superposición, formularios y gestión de páginas.
- Protección automática de bandas laterales (CSV, sellos) y campos de firma.
- OCR local con Tesseract (español e inglés) y OCR/preguntas opcionales con Gemini (clave propia).

Todo el procesamiento ocurre en el dispositivo. La contraseña y la clave privada del certificado nunca salen de él.
