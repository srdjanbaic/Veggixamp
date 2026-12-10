
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

let playerWindow;

function createPlayer() {
    playerWindow = new BrowserWindow({
        icon: path.join(__dirname, 'build/icons/256x256.png'),
        width: 720,
        height: 340,
        minWidth: 720,
        minHeight: 340,
        maxWidth: 720,
        maxHeight: 340,
        frame: false,
        resizable: false,
        autoHideMenuBar: true,
        backgroundColor: '#29221e',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    });

    playerWindow.loadFile(path.join(__dirname, 'src/index.html'));
}

app.whenReady().then(() => {
    createPlayer();

    ipcMain.on('window-minimize', () => {
        if (playerWindow) playerWindow.minimize();
    });

    ipcMain.on('window-close', () => {
        if (playerWindow) playerWindow.close();
    });

    ipcMain.on('set-track-title', (event, title) => {
        if (!playerWindow || event.sender !== playerWindow.webContents) return;
        if (typeof title !== 'string') return;

        playerWindow.setTitle(title.slice(0, 256));
    });

    ipcMain.handle('set-window-mode', (event, enabled) => {
        if (typeof enabled !== 'boolean' || !playerWindow) return false;

        if (enabled) {
            playerWindow.setMinimumSize(720, 500);
            playerWindow.setMaximumSize(720, 500);
            playerWindow.setResizable(false);
            playerWindow.setSize(720, 500);
        } else {
            playerWindow.setMinimumSize(720, 340);
            playerWindow.setMaximumSize(720, 340);
            playerWindow.setResizable(false);
            playerWindow.setSize(720, 340);
        }

        return true;
    });

    ipcMain.handle('open-audio-files', async () => {
        const result = await dialog.showOpenDialog(playerWindow, {
            title: 'Add music to Veggixamp',
            properties: ['openFile', 'multiSelections'],
            filters: [{
                name: 'Audio files',
                extensions: [
                    'mp3', 'wav', 'ogg', 'flac',
                    'm4a', 'aac', 'opus', 'wma'
                ]
            }]
        });

        if (result.canceled) return [];

        return result.filePaths.map(filePath => ({
            path: filePath,
            name: path.basename(filePath)
        }));
    });

    ipcMain.handle('get-audio-url', async (event, filePath) => {
        if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) {
            throw new Error('Invalid audio file path');
        }

        if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
            throw new Error('Audio file not found');
        }

        return pathToFileURL(filePath).href;
    });
});

app.on('window-all-closed', () => {
    app.quit();
});
