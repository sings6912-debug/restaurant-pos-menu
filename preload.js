const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('SKM_DESKTOP', {
  isDesktop: true,
  version: '1.0.0',
  getConfig: () => ipcRenderer.invoke('skm-get-config'),
  saveConfig: (cfg) => ipcRenderer.invoke('skm-save-config', cfg),
  getPrinters: () => ipcRenderer.invoke('skm-get-printers'),
  openSettings: () => ipcRenderer.invoke('skm-open-settings'),
  printStation: (station, html, options = {}) =>
    ipcRenderer.invoke('skm-print-station', {
      station,
      html,
      printerName: options.printerName || '',
      copies: options.copies || 1
    }),
  printBatch: (jobs) => ipcRenderer.invoke('skm-print-batch', jobs),
  testPrint: (station) => ipcRenderer.invoke('skm-test-print', station)
});
