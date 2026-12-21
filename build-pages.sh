#!/usr/bin/env bash
# Compila PapuWhats y deja la web lista en la raíz para GitHub Pages.
# No borra nada: solo escribe index.html, assets/ nuevos y sw.js.
set -euo pipefail
cd "$(dirname "$0")"
npx vite build --config vite.pages.config.ts
test -f dist-pages/pages-entry.html
cp dist-pages/pages-entry.html index.html
mkdir -p assets
cp -r dist-pages/assets/. assets/
cp public/sw.js sw.js
echo "Listo: index.html, assets/ y sw.js actualizados en la raíz."
