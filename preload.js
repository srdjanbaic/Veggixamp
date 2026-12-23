const { contextBridge, ipcRenderer, webUtils } = require('electron');

const send = channel => (...args) => ipcRenderer.send(channel, ...args);
const invoke = channel => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('veggixamp', {
    minimize: () => ipcRenderer.send('window-minimize'),
    close: () => ipcRenderer.send('window-close'),
    setLayout: invoke('set-layout'),
    startDrag: send('drag-start'),
    startResize: () => ipcRenderer.send('resize-start'),
    endPointer: () => ipcRenderer.send('pointer-end'),
    setAlwaysOnTop: send('set-always-on-top'),
    setTrackTitle: title => ipcRenderer.send('set-track-title', String(title || '').slice(0, 256)),
    popupMenu: invoke('popup-menu'),

    openAudioFiles: () => ipcRenderer.invoke('open-audio-files'),
    openAudioFolder: () => ipcRenderer.invoke('open-audio-folder'),
    expandPaths: invoke('expand-paths'),
    pathForFile: file => webUtils.getPathForFile(file),
    getAudioFile: invoke('get-audio-file'),
    findMissingFiles: invoke('find-missing-files'),
    readMetadata: invoke('read-metadata'),
    showInFolder: send('show-in-folder'),
    openPlaylist: () => ipcRenderer.invoke('open-playlist'),
    savePlaylist: invoke('save-playlist'),

    listSkins: () => ipcRenderer.invoke('list-skins'),
    loadSkin: invoke('load-skin'),
    importSkin: invoke('import-skin'),

    getVersion: () => ipcRenderer.invoke('get-app-version'),
    ready: () => ipcRenderer.invoke('renderer-ready'),
    onOpenFiles: callback => ipcRenderer.on('open-files', (event, tracks) => callback(tracks)),
    onPanelClosed: callback => ipcRenderer.on('panel-closed', (event, name) => callback(name))
});
