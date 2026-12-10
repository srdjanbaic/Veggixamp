const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('veggixamp', {
    minimize: () => ipcRenderer.send('window-minimize'),
    close: () => ipcRenderer.send('window-close'),

    setWindowMode: (enabled) =>
        ipcRenderer.invoke('set-window-mode', enabled === true),

    openAudioFiles: () =>
        ipcRenderer.invoke('open-audio-files'),

    getAudioUrl: (filePath) =>
        ipcRenderer.invoke('get-audio-url', filePath)
});
