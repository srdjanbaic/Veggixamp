const { app, Menu, dialog, ipcMain, shell } = require('electron');
const path = require('path');
const files = require('./app/files.js');
const layout = require('./app/windows.js');

const userArguments = argv => argv.slice(app.isPackaged ? 1 : 2);
const launchPaths = files.pathsFromArguments(userArguments(process.argv), process.cwd());

let playerWindow = null;
let rendererReady = false;
let waitingPaths = launchPaths;

// Drugo pokretanje (npr. dupli klik u Caji) šalje fajlove već otvorenom programu.
if (!app.requestSingleInstanceLock({ paths: launchPaths })) {
    app.quit();
} else {
    app.on('second-instance', (event, argv, cwd, data) => {
        if (playerWindow) {
            if (playerWindow.isMinimized()) playerWindow.restore();
            playerWindow.focus();
        }
        openPaths(Array.isArray(data?.paths) ? data.paths : []);
    });
    app.whenReady().then(start);
}

async function openPaths(paths) {
    if (!paths.length) return;
    if (!rendererReady) { waitingPaths.push(...paths); return; }
    const tracks = await files.expandPaths(paths);
    if (tracks.length) playerWindow?.webContents.send('open-files', tracks);
}

function start() {
    playerWindow = layout.createMain(__dirname);
    playerWindow.loadFile(path.join(__dirname, 'src/index.html'));
    playerWindow.on('closed', () => { playerWindow = null; app.quit(); });

    ipcMain.on('window-minimize', () => playerWindow?.minimize());
    ipcMain.on('window-close', () => playerWindow?.close());
    ipcMain.on('drag-start', (event, name) => layout.startDrag(name));
    ipcMain.on('resize-start', () => layout.startResize());
    ipcMain.on('pointer-end', () => layout.stopPointer());
    ipcMain.on('set-always-on-top', (event, enabled) => playerWindow?.setAlwaysOnTop(enabled === true));
    ipcMain.on('show-in-folder', (event, filePath) => {
        if (typeof filePath === 'string' && path.isAbsolute(filePath)) shell.showItemInFolder(filePath);
    });
    ipcMain.on('set-track-title', (event, title) => {
        if (typeof title === 'string') playerWindow?.setTitle(title.slice(0, 256));
    });

    ipcMain.handle('set-layout', (event, next) => layout.setLayout(next));
    ipcMain.handle('get-app-version', () => app.getVersion());
    ipcMain.handle('get-audio-file', (event, filePath) => files.getAudioFile(filePath));
    ipcMain.handle('find-missing-files', (event, paths) => files.findMissing(paths));
    ipcMain.handle('read-metadata', (event, paths) => files.readMetadata(paths));
    ipcMain.handle('expand-paths', (event, paths) => files.expandPaths(paths));

    ipcMain.handle('renderer-ready', async () => {
        rendererReady = true;
        const paths = waitingPaths;
        waitingPaths = [];
        return files.expandPaths(paths);
    });

    ipcMain.handle('open-audio-files', async () => {
        const result = await dialog.showOpenDialog(playerWindow, {
            title: 'Add music to Veggixamp',
            properties: ['openFile', 'multiSelections'],
            filters: [{ name: 'Audio files and playlists', extensions: [...files.AUDIO_EXTENSIONS, ...files.PLAYLIST_EXTENSIONS] }]
        });
        return result.canceled ? [] : files.expandPaths(result.filePaths);
    });
    ipcMain.handle('open-audio-folder', async () => {
        const result = await dialog.showOpenDialog(playerWindow, {
            title: 'Add folder to Veggixamp', properties: ['openDirectory', 'multiSelections']
        });
        return result.canceled ? [] : files.expandPaths(result.filePaths);
    });
    ipcMain.handle('open-playlist', async () => {
        const result = await dialog.showOpenDialog(playerWindow, {
            title: 'Open playlist', properties: ['openFile'],
            filters: [{ name: 'M3U playlist', extensions: files.PLAYLIST_EXTENSIONS }]
        });
        if (result.canceled) return null;
        const filePath = result.filePaths[0];
        return { name: path.parse(filePath).name.slice(0, 40), tracks: await files.readM3U(filePath) };
    });
    ipcMain.handle('save-playlist', async (event, name, tracks) => {
        const safeName = String(name).replace(/[\\/:*?"<>|]/g, '_');
        const result = await dialog.showSaveDialog(playerWindow, {
            title: 'Save playlist', defaultPath: `${safeName}.m3u8`,
            filters: [{ name: 'M3U playlist', extensions: ['m3u8', 'm3u'] }]
        });
        if (result.canceled || !result.filePath) return false;
        await files.writeM3U(result.filePath, tracks);
        return true;
    });

    ipcMain.handle('list-skins', () => files.listSkins());
    ipcMain.handle('load-skin', (event, name) => files.loadSkin(name));
    ipcMain.handle('import-skin', async (event, filePath) => {
        if (filePath) return files.importSkin(filePath);
        const result = await dialog.showOpenDialog(playerWindow, {
            title: 'Load Winamp skin', properties: ['openFile'],
            filters: [{ name: 'Classic Winamp skin', extensions: ['wsz', 'zip'] }]
        });
        return result.canceled ? null : files.importSkin(result.filePaths[0]);
    });

    // Prikazuje sistemski meni i vraća id izabrane stavke (ili null).
    ipcMain.handle('popup-menu', (event, items, windowName) => new Promise(resolve => {
        const build = list => list.map(item => ({
            label: item.label, type: item.type, checked: item.checked, enabled: item.enabled !== false,
            submenu: item.submenu && build(item.submenu),
            click: item.id ? () => resolve(item.id) : undefined
        }));
        const target = layout.get(windowName);
        Menu.buildFromTemplate(build(items)).popup({
            window: target && !target.isDestroyed() ? target : playerWindow,
            callback: () => setTimeout(() => resolve(null), 200)
        });
    }));
}

app.on('window-all-closed', () => app.quit());
