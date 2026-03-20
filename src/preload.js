const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("usageMonitor", {
  getState: () => ipcRenderer.invoke("get-state"),
  refreshAll: () => ipcRenderer.invoke("refresh-all"),
  openLogin: (providerId) => ipcRenderer.invoke("open-login", providerId),
  openExternal: (providerId) => ipcRenderer.invoke("open-external", providerId),
  getTrayMode: () => ipcRenderer.invoke("get-tray-mode"),
  setTrayMode: (mode) => ipcRenderer.invoke("set-tray-mode", mode),
  getRefreshInterval: () => ipcRenderer.invoke("get-refresh-interval"),
  setRefreshInterval: (minutes) => ipcRenderer.invoke("set-refresh-interval", minutes),
  getLanguage: () => ipcRenderer.invoke("get-language"),
  getSupportedLanguages: () => ipcRenderer.invoke("get-supported-languages"),
  setLanguage: (lang) => ipcRenderer.invoke("set-language", lang),
  quit: () => ipcRenderer.invoke("quit-app"),
  onStateUpdated: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on("state-updated", listener);
    return () => ipcRenderer.removeListener("state-updated", listener);
  },
});
