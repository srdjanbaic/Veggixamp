const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('veggixamp', {
    minimize: () => ipcRenderer.send('window-minimize'),
    close: () => ipcRenderer.send('window-close'),

    setWindowMode: (enabled, panels) =>
        ipcRenderer.invoke('set-window-mode', enabled === true, panels),

    setTrackTitle: (title) =>
        ipcRenderer.send('set-track-title', String(title || '').slice(0, 256)),

    openAudioFiles: () =>
        ipcRenderer.invoke('open-audio-files'),

    getAudioFile: (filePath) =>
        ipcRenderer.invoke('get-audio-file', filePath),

    findMissingFiles: (filePaths) =>
        ipcRenderer.invoke('find-missing-files', filePaths),

    getVersion: () =>
        ipcRenderer.invoke('get-app-version')
});
