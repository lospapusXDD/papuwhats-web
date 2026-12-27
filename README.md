# 💬 PapuWhats Web

Nueva versión remodelada de **PapuWhats**, la aplicación de mensajería privada oficial de **PapusBank**.

🌐 **Web en vivo:** [https://lospapusxdd.github.io/papuwhats-web/](https://lospapusxdd.github.io/papuwhats-web/)

---

## ✨ Características y Funcionalidades

- 🎨 **Diseño Moderno & Paleta Orgánica:** Interfaz oscura premium con acentos en tonos ámbar, hueso, musgo y arcilla.
- 🔐 **Autenticación con PapusBank:** Inicio de sesión seguro con Usuario / Nick y contraseña, con soporte de verificación en dos pasos (2FA OTP).
- 💬 **Mensajería en Tiempo Real:** Conversaciones privadas con amigos del banco, guardadas en PostgreSQL.
- 🔊 **Efectos de Sonido Procedurales:** Tono de envío, tono de recepción y timbres sintetizados con Web Audio API.
- 🎙️ **Notas de Voz:** Grabación de notas de voz en directo con forma de onda animada.
- 📞 **Llamadas y Videollamadas:** Simulación de llamadas de voz y videollamadas con acceso a cámara web local.
- 📱 **Diseño 100% Responsivo:** Adaptado para teléfonos móviles, tablets y monitores de escritorio.
- 😀 **Reacciones con emoji:** toca un mensaje y reacciona; vuelve a tocar tu reacción para quitarla.
- 📊 **Encuestas:** desde el clip (📎 → Encuesta). Un voto por persona, se puede cambiar o quitar.
- ✏️ **Editar y copiar:** tus textos se pueden editar durante 15 minutos (aparece «editado»).
- 🔍 **Buscar en el chat:** menú ⋮ → Buscar en el chat, con resaltado y flechas entre resultados.
- ✍️ **Formato y emojis:** `*negrita*`, `_cursiva_`, `~tachado~`, ` ```mono``` `, enlaces tocables y selector de emojis en español.
- 🏦 **Pacto Papu:** al crear cuenta se aceptan los términos de PapusBank con un sello (`src/components/papu/pacto.tsx`). La web usa una copia del build con ese cambio aplicado a mano (`assets/pages-entry-SinClave1.js`, que también trae el arreglo de `src/lib/papu/guardado.ts`: la clave ya no queda en el navegador durante el código de 2 pasos); el próximo `./build-pages.sh` ya lo trae desde el código y la reemplaza.
- 💸 **Enviar PPC desde el chat:** 📎 → Enviar PPC. Usa la misma transferencia de PapusBank (`POST /api/bank/transfer`) y solo después publica la tarjeta en el chat. Quien la recibe puede comprobarla en sus movimientos del banco, así un pago falso se nota.

Las reacciones, votos y ediciones viajan como mensajes JSON (`{"kind":"reaction"|"vote"|"edit","targetId":…}`), así funcionan con el servidor actual sin tocar la base de datos.

---

## 📦 Instalación y Descargas por Plataforma

### 🤖 Android (PWA - Instalación Directa)
No necesitas descargar APK de fuentes desconocidas ni pagar tienda:
1. Abre [https://lospapusxdd.github.io/papuwhats-web/](https://lospapusxdd.github.io/papuwhats-web/) desde **Google Chrome**, **Brave** o **Edge** en tu celular Android.
2. Pulsa en el menú de tres puntos `⋮` arriba a la derecha.
3. Selecciona **"Instalar aplicación"** o **"Añadir a pantalla de inicio"**.
4. ¡Listo! Se instalará como app nativa con icono propio, pantalla completa y acceso a micrófono/cámara.

---

### 🐧 Linux (AppImage & deb)
- **AppImage:** Ejecutable universal que funciona en Ubuntu, Debian, Fedora, Arch, Linux Mint, etc.
  ```bash
  chmod +x PapuWhats-1.0.0.AppImage
  ./PapuWhats-1.0.0.AppImage
  ```
- **Compilación manual:**
  ```bash
  npm install
  npm run electron:build:linux
  ```

---

### 🪟 Windows (Portátil & Instalador)
- **Versión Portable:** Descomprime `PapuWhats-1.0.0-win.zip` y haz doble clic en `PapuWhats.exe`.
- **Compilación con GitHub Actions:** Cada vez que se crea un tag o se ejecuta el workflow de GitHub Actions, se compila automáticamente el instalador `.exe` (NSIS) de 64 bits y se publica en los Releases de GitHub.

---

### 🍎 macOS (DMG & Zip)
- Los paquetes `.dmg` para macOS se generan automáticamente a través del workflow de GitHub Actions (`release-builds.yml`) en runner nativo de Apple macOS.
- **Compilación manual en macOS:**
  ```bash
  npm install
  npm run electron:build:mac
  ```

---

## 🛠️ Tecnologías

- **React 19** + **TypeScript**
- **Vite 8** + **Tailwind CSS v4**
- **Electron** (Empaquetado de escritorio multiplataforma)
- **Zustand** (Gestión de estado)
- **Motion** (Animaciones fluidas)
- **Web Audio API** + **WebRTC** (Llamadas P2P reales)
- **PapusBank API** (`https://papusbank.serveousercontent.com`)



## Créditos de terceros

- Selector de emojis: [emoji-picker-element](https://github.com/nolanlawson/emoji-picker-element) (Apache-2.0).
- `emoji-es.json`: datos de emojis en español de emoji-picker-element-data (Apache-2.0, basados en Unicode CLDR), servidos desde la propia web para no depender de otra página.

## Instaladores e integridad (SHA-256)

`install.sh` (Linux) e `install.ps1` (Windows) comparan el SHA-256 del archivo descargado con el valor oficial del release antes de instalar; si no coincide, borran la descarga y no instalan nada. Los valores están en `SHA256SUMS.txt` (son los que GitHub publica en la página del release v1.0.0). **Al sacar un release nuevo**, actualiza la URL y el hash en los dos scripts y en `SHA256SUMS.txt`.

## App de escritorio (Electron): permisos

La ventana solo concede cámara, micrófono y notificaciones a la propia app (`https://lospapusxdd.github.io/papuwhats-web/` o el bundle local `dist/`). Cualquier enlace a otro sitio se abre en el navegador del sistema, no dentro de la app.
