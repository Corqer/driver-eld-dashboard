const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isDesktop: true,
  writeDailyLog: (dateKey, payload, textSummary) =>
    ipcRenderer.invoke('log:writeDay', { dateKey, payload, textSummary }),
  openLogsFolder: () => ipcRenderer.invoke('log:openFolder'),
});
