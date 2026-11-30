
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('veggixamp', {
    minimize: () => ipcRenderer.send('window-minimize'),
    close: () => ipcRenderer.send('window-close'),

    openAudioFiles: () =>
        ipcRenderer.invoke('open-audio-files'),

    getAudioUrl: (filePath) =>
        ipcRenderer.invoke('get-audio-url', filePath)
});
