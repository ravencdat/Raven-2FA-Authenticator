// Windows / desktop wrapper. It shows the same web app in its own window.
const { app, BrowserWindow, session, shell } = require("electron");
const path = require("path");

// One window only: a second launch focuses the existing one.
if (!app.requestSingleInstanceLock()) app.quit();

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 360,
    minHeight: 560,
    title: "Raven 2FA Authenticator",
    icon: path.join(__dirname, "..", "www", "icons", "icon-512.png"),
    backgroundColor: "#F6F6F3",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });

  win.loadFile(path.join(__dirname, "..", "www", "index.html"));

  // Links such as "2FA setup guide" open in the normal browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith("file://")) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); }
  });

  app.on("second-instance", () => { if (win.isMinimized()) win.restore(); win.focus(); });
}

app.whenReady().then(() => {
  // Only the camera (for QR codes) and the clipboard may be used. Nothing else.
  const allowed = new Set(["media", "clipboard-sanitized-write"]);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(allowed.has(permission)));
  createWindow();
});

app.on("window-all-closed", () => app.quit());
