#!/usr/bin/env bash
set -e

echo "💬 Instalando PapuWhats Desktop..."

OS="$(uname -s)"
case "${OS}" in
    Linux*)     PLATFORM="linux";;
    Darwin*)    PLATFORM="mac";;
    CYGWIN*|MINGW*|MSYS*) PLATFORM="windows";;
    *)          PLATFORM="unknown";;
esac

if [ "$PLATFORM" = "linux" ]; then
    INSTALL_DIR="$HOME/.local/bin"
    DESKTOP_DIR="$HOME/.local/share/applications"
    ICON_DIR="$HOME/.local/share/icons/hicolor/512x512/apps"
    mkdir -p "$INSTALL_DIR" "$DESKTOP_DIR" "$ICON_DIR"

    echo "⬇️  Descargando PapuWhats para Linux..."
    # SHA-256 publicado por GitHub para el asset del release v1.0.0 (ver SHA256SUMS.txt).
    # Si sacas un release nuevo, actualiza la URL y este hash.
    APPIMAGE_URL="https://github.com/lospapusXDD/papuwhats-web/releases/download/v1.0.0/PapuWhats-1.0.0.AppImage"
    APPIMAGE_SHA256="0cdf251fae68e99f99f93e377017600a49708c45b31d16c2859662916c0dd323"
    TMP_FILE="$(mktemp "$INSTALL_DIR/.papuwhats.XXXXXX")"
    trap 'rm -f "$TMP_FILE"' EXIT
    curl -fL --progress-bar -o "$TMP_FILE" "$APPIMAGE_URL"

    echo "🔐 Verificando integridad (SHA-256)..."
    if command -v sha256sum >/dev/null 2>&1; then
        GOT_SHA256="$(sha256sum "$TMP_FILE" | cut -d' ' -f1)"
    else
        GOT_SHA256="$(shasum -a 256 "$TMP_FILE" | cut -d' ' -f1)"
    fi
    if [ "$GOT_SHA256" != "$APPIMAGE_SHA256" ]; then
        echo "❌ El archivo descargado no coincide con el oficial (SHA-256 distinto). No se instaló nada."
        echo "   Esperado: $APPIMAGE_SHA256"
        echo "   Obtenido: $GOT_SHA256"
        exit 1
    fi
    mv -f "$TMP_FILE" "$INSTALL_DIR/papuwhats.AppImage"
    trap - EXIT
    chmod 755 "$INSTALL_DIR/papuwhats.AppImage"

    echo "🎨 Configurando icono..."
    curl -fsSL -o "$ICON_DIR/papuwhats.png" "https://raw.githubusercontent.com/lospapusXDD/papuwhats-web/main/icon-512.png" || true

    echo "🖥️  Creando acceso directo en el menú de aplicaciones..."
    cat <<DESKTOP_EOF > "$DESKTOP_DIR/papuwhats.desktop"
[Desktop Entry]
Name=PapuWhats
Comment=Cliente oficial de escritorio para PapuWhats y PapusBank
Exec=$INSTALL_DIR/papuwhats.AppImage %U
Terminal=false
Type=Application
Icon=$ICON_DIR/papuwhats.png
Categories=Network;InstantMessaging;Chat;
StartupWMClass=PapuWhats
DESKTOP_EOF
    chmod +x "$DESKTOP_DIR/papuwhats.desktop"

    if command -v update-desktop-database >/dev/null 2>&1; then
        update-desktop-database "$DESKTOP_DIR" || true
    fi

    echo ""
    echo "✅ ¡PapuWhats se instaló con éxito en tu sistema!"
    echo "💡 Puedes abrirlo desde tu menú de aplicaciones o ejecutando:"
    echo "   $INSTALL_DIR/papuwhats.AppImage &"
    echo ""

    if [ -n "$DISPLAY" ] || [ -n "$WAYLAND_DISPLAY" ]; then
        echo "🚀 Iniciando PapuWhats..."
        "$INSTALL_DIR/papuwhats.AppImage" &
    fi
elif [ "$PLATFORM" = "mac" ]; then
    echo "🍎 Para macOS, accede a la versión web o compila desde el repo:"
    echo "   https://lospapusxdd.github.io/papuwhats-web/"
    open "https://lospapusxdd.github.io/papuwhats-web/" || true
else
    echo "⚠️ En Windows ejecuta en PowerShell:"
    echo "   irm https://lospapusxdd.github.io/papuwhats-web/install.ps1 | iex"
fi
