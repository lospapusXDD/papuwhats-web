const { app, BrowserWindow, session, Tray, Menu, nativeImage, shell } = require('electron');
const path = require('path');

// ── Orígenes de confianza (parche de auditoría) ──
const REMOTE_URL = 'https://lospapusxdd.github.io/papuwhats-web/';
const TRUSTED_ORIGIN = 'https://lospapusxdd.github.io';
const LOCAL_PATH = path.join(__dirname, '../dist/index.html');

const LOCAL_DIR = path.resolve(__dirname, '../dist');
function parseUrl(u) { try { return new URL(String(u)); } catch (e) { return null; } }
// file:// solo cuenta como app si está dentro del bundle local (dist/)
function isLocalBundle(x) {
  try {
    const f = path.resolve(require('url').fileURLToPath(x));
    return f === LOCAL_DIR || f.startsWith(LOCAL_DIR + path.sep);
  } catch (e) { return false; }
}
// Origen de la app (para permisos): GitHub Pages del dueño o el bundle local
function isTrustedUrl(u) {
  const x = parseUrl(u);
  if (!x) return false;
  if (x.protocol === 'file:') return isLocalBundle(x);
  return x.origin === TRUSTED_ORIGIN;
}
// URL que puede abrirse DENTRO de la ventana: solo la app (ruta /papuwhats-web/) o el bundle local
function isAppUrl(u) {
  const x = parseUrl(u);
  if (!x) return false;
  if (x.protocol === 'file:') return isLocalBundle(x);
  return x.origin === TRUSTED_ORIGIN && (x.pathname === '/papuwhats-web' || x.pathname.startsWith('/papuwhats-web/'));
}
function openExternalSafe(u) {
  const x = parseUrl(u);
  if (x && (x.protocol === 'https:' || x.protocol === 'http:' || x.protocol === 'mailto:')) {
    shell.openExternal(x.href).catch(() => {});
  }
}

let mainWindow = null;
let tray = null;
let isQuitting = false;

// Configurar App ID para notificaciones nativas en Windows
if (process.platform === 'win32') {
  app.setAppUserModelId(process.execPath || 'com.papusbank.papuwhats');
}

// Mantener ejecución activa y fluida en segundo plano
app.commandLine.appendSwitch('enable-features', 'WebRTCPipeWireCapturer');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

function createWindow() {
  const iconPath = path.join(__dirname, '../build/icon.png');

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 400,
    minHeight: 600,
    title: 'PapuWhats',
    backgroundColor: '#0c0b09',
    icon: iconPath,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false, // CRÍTICO: No pausar timers ni llamadas en segundo plano
    },
    autoHideMenuBar: true,
  });

  // Al cerrar la ventana, ocultar a la bandeja del sistema (segundo plano) en vez de terminar la app
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      if (tray && process.platform === 'win32') {
        tray.displayBalloon({
          title: 'PapuWhats',
          content: 'PapuWhats sigue activo en segundo plano para recibir llamadas y mensajes.',
        });
      }
      return false;
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Permisos (cámara, micrófono, notificaciones) SOLO para la propia app:
  // la web oficial en GitHub Pages o el bundle local. Cualquier otro sitio queda denegado.
  const allowed = ['media', 'notifications', 'microphone', 'camera'];
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const url = (details && details.requestingUrl) || (webContents && webContents.getURL()) || '';
    callback(isTrustedUrl(url) && allowed.includes(permission));
  });
  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    return isTrustedUrl(requestingOrigin || (webContents && webContents.getURL()) || '');
  });
  session.defaultSession.setDevicePermissionHandler((details) => isTrustedUrl((details && details.origin) || ''));

  // Navegación: la ventana solo muestra la app; los enlaces externos se abren en el navegador del sistema
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) {
      event.preventDefault();
      openExternalSafe(url);
    }
  });
  mainWindow.webContents.on('will-redirect', (event, url) => {
    if (!isAppUrl(url)) {
      event.preventDefault();
      openExternalSafe(url);
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAppUrl(url)) return { action: 'allow' };
    openExternalSafe(url);
    return { action: 'deny' };
  });

  // Cargar URL en vivo (se actualiza solo) con fallback offline

  mainWindow.loadURL(REMOTE_URL).catch(() => {
    console.log('[PapuWhats] Sin conexión remota, cargando bundle local offline...');
    mainWindow.loadFile(LOCAL_PATH);
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) {
      mainWindow.reload();
    }
  });
}

function createTray() {
  const iconPath = path.join(__dirname, '../build/icon.png');
  tray = new Tray(iconPath);
  tray.setToolTip('PapuWhats (Activo en segundo plano)');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Abrir PapuWhats',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Salir completamente',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    }
  });
}

// Single Instance Lock: evitar abrir múltiples instancias
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow();
    try {
      createTray();
    } catch (e) {
      console.warn('[Tray notice]:', e);
    }

    app.on('activate', () => {
      if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
      } else {
        createWindow();
      }
    });
  });
}

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  // Mantener la app en segundo plano en la bandeja
});
