// Raspored prozora: Normal Mode je jedan prozor, a u Winamp Mode-u su player,
// ekvilajzer i playlista zasebni prozori koji se lepe jedan za drugi.
const { app, BrowserWindow, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { snapDelta, dockedGroup, stackedBelow } = require('../src/js/lib.js');

const NORMAL_SIZE = { width: 720, height: 340 };
// Mere ugrađenog izgleda; iste koristi src/css/player.css.
const NATIVE = { width: 460, main: 172, equalizer: 150, playlist: 240, playlistMin: 120, shaded: 20 };
// Mere klasičnih skinova; playlista raste u koracima od 29 piksela.
const SKIN = { width: 275, main: 116, equalizer: 116, playlist: 174, playlistMin: 116, step: 29, shaded: 14 };
const NAMES = ['main', 'equalizer', 'playlist'];

const windows = {};
const rects = {};
let layout = {
    winamp: false, scale: 0,
    visible: { equalizer: true, playlist: true },
    shaded: { main: false, equalizer: false, playlist: false }
};
let saved = {};
let heights = { native: NATIVE.playlist, skin: SKIN.playlist };
let started = false;
let quitting = false;
let pointerTimer = null;
let saveTimer = null;

const stateFile = () => path.join(app.getPath('userData'), 'windows.json');
const isVisible = name => name === 'main' || layout.visible[name];

function loadState() {
    try { saved = JSON.parse(fs.readFileSync(stateFile(), 'utf8')) || {}; } catch { saved = {}; }
    if (Number.isFinite(saved.heights?.native)) heights.native = Math.max(NATIVE.playlistMin, saved.heights.native);
    if (Number.isFinite(saved.heights?.skin)) heights.skin = Math.max(SKIN.playlistMin, saved.heights.skin);
}

function saveState() {
    clearTimeout(saveTimer);
    saveTimer = null;
    const state = { x: rects.main.x, y: rects.main.y, heights };
    if (layout.winamp) {
        state.scale = layout.scale;
        state.offsets = Object.fromEntries(['equalizer', 'playlist'].map(name =>
            [name, { x: rects[name].x - rects.main.x, y: rects[name].y - rects.main.y }]));
    } else {
        state.scale = saved.scale;
        state.offsets = saved.offsets;
    }
    saved = state;
    try { fs.writeFileSync(stateFile(), JSON.stringify(state)); }
    catch (error) { console.error('Cannot save window layout:', error); }
}
function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveState, 400);
}

function sizeOf(name) {
    if (!layout.winamp) return { ...NORMAL_SIZE };
    if (layout.scale) {
        const height = layout.shaded[name] ? SKIN.shaded : name === 'playlist' ? heights.skin : SKIN[name];
        return { width: SKIN.width * layout.scale, height: height * layout.scale };
    }
    const height = layout.shaded[name] ? NATIVE.shaded : name === 'playlist' ? heights.native : NATIVE[name];
    return { width: NATIVE.width, height };
}

function applyRect(name) {
    const win = windows[name];
    const rect = rects[name];
    if (!win || win.isDestroyed()) return;
    // Najpre se oslobađaju granice, inače stara veličina može da blokira novu.
    const [width, height] = win.getSize();
    if (width !== rect.width || height !== rect.height) {
        win.setMinimumSize(1, 1);
        win.setMaximumSize(8192, 8192);
        win.setBounds(rect);
        win.setMinimumSize(rect.width, rect.height);
        win.setMaximumSize(rect.width, rect.height);
        win.setResizable(false);
    } else {
        win.setPosition(rect.x, rect.y);
    }
}

function visibleRects() {
    return Object.fromEntries(NAMES.filter(name => isVisible(name) && rects[name]).map(name => [name, rects[name]]));
}
const workArea = rect => screen.getDisplayMatching(rect).workArea;

// Ceo spojeni niz se podiže ako bi donji prozor izašao van ekrana.
function keepOnScreen() {
    const group = dockedGroup('main', visibleRects());
    const area = workArea(rects.main);
    const lowest = Math.max(...group.map(name => rects[name].y + rects[name].height));
    const highest = Math.min(...group.map(name => rects[name].y));
    const shift = Math.min(lowest - (area.y + area.height), highest - area.y);
    if (shift > 0) group.forEach(name => { rects[name].y -= shift; });
}

function arrange() {
    const offsets = saved.offsets;
    const useSaved = !started && offsets && saved.scale === layout.scale;
    let y = rects.main.y + rects.main.height;
    ['equalizer', 'playlist'].forEach(name => {
        rects[name] = { x: rects.main.x, y, ...sizeOf(name) };
        if (isVisible(name)) y += rects[name].height;
        if (useSaved && Number.isFinite(offsets[name]?.x) && Number.isFinite(offsets[name]?.y)) {
            rects[name].x = rects.main.x + offsets[name].x;
            rects[name].y = rects.main.y + offsets[name].y;
        }
    });
}

function changeHeight(name, height) {
    const below = stackedBelow(name, visibleRects());
    const change = height - rects[name].height;
    rects[name].height = height;
    below.forEach(other => { rects[other].y += change; });
}

function hidePanel(name) {
    stackedBelow(name, visibleRects()).forEach(other => { rects[other].y -= rects[name].height; });
}

function showPanel(name) {
    const current = rects[name];
    const others = visibleRects();
    Object.keys(others).filter(other => other !== name && other !== 'main').forEach(other => {
        const rect = others[other];
        const overlaps = rect.x < current.x + current.width && current.x < rect.x + rect.width &&
            rect.y < current.y + current.height && current.y < rect.y + rect.height;
        if (overlaps) rect.y = current.y + current.height;
    });
}

function setLayout(next) {
    if (!windows.main || !next || typeof next !== 'object') return;
    const previous = layout;
    layout = {
        winamp: next.winamp === true,
        scale: [1, 2, 3].includes(next.scale) ? next.scale : 0,
        visible: { equalizer: next.visible?.equalizer !== false, playlist: next.visible?.playlist !== false },
        shaded: Object.fromEntries(NAMES.map(name => [name, next.shaded?.[name] === true]))
    };

    const rebuilt = !started || layout.winamp !== previous.winamp || layout.scale !== previous.scale;
    if (rebuilt) {
        Object.assign(rects.main, sizeOf('main'));
        if (layout.winamp) arrange();
    } else if (layout.winamp) {
        ['equalizer', 'playlist'].forEach(name => {
            if (previous.visible[name] && !layout.visible[name]) {
                layout.visible[name] = true;
                hidePanel(name);
                layout.visible[name] = false;
            }
        });
        NAMES.forEach(name => {
            const { height } = sizeOf(name);
            if (height !== rects[name].height) changeHeight(name, height);
        });
        ['equalizer', 'playlist'].forEach(name => {
            if (!previous.visible[name] && layout.visible[name]) showPanel(name);
        });
    }
    if (layout.winamp) keepOnScreen();
    refresh();
    started = true;
    saveSoon();
}

function refresh() {
    applyRect('main');
    ['equalizer', 'playlist'].forEach(name => {
        const win = windows[name];
        if (!win || win.isDestroyed()) return;
        if (layout.winamp && isVisible(name)) {
            applyRect(name);
            if (!win.isVisible()) {
                win.showInactive();
                applyRect(name);
            }
        } else if (win.isVisible()) {
            win.hide();
        }
    });
}

/* ---------- Pomeranje mišem ---------- */

function followPointer(update) {
    stopPointer();
    const start = screen.getCursorScreenPoint();
    pointerTimer = setInterval(() => {
        const point = screen.getCursorScreenPoint();
        update(point.x - start.x, point.y - start.y);
    }, 10);
}
function stopPointer() {
    if (!pointerTimer) return;
    clearInterval(pointerTimer);
    pointerTimer = null;
    saveSoon();
}

function startDrag(name) {
    if (!layout.winamp || !isVisible(name)) return;
    const visible = visibleRects();
    const group = name === 'main' ? dockedGroup('main', visible) : [name];
    const origin = Object.fromEntries(NAMES.map(item => [item, { ...rects[item] }]));
    const fixed = Object.keys(visible).filter(item => !group.includes(item)).map(item => visible[item]);

    followPointer((dx, dy) => {
        const moved = group.map(item => ({ ...origin[item], x: origin[item].x + dx, y: origin[item].y + dy }));
        const snap = snapDelta(moved, fixed, workArea(moved[0]));
        // Sakriveni prozori prate player, da se vrate na isto mesto pored njega.
        const movable = name === 'main' ? NAMES.filter(item => group.includes(item) || !isVisible(item)) : group;
        movable.forEach(item => {
            const x = origin[item].x + dx + snap.dx;
            const y = origin[item].y + dy + snap.dy;
            if (rects[item].x === x && rects[item].y === y) return;
            rects[item].x = x;
            rects[item].y = y;
            if (isVisible(item)) applyRect(item);
        });
    });
}

function startResize() {
    if (!layout.winamp || layout.shaded.playlist) return;
    const kind = layout.scale ? 'skin' : 'native';
    const original = heights[kind];
    followPointer((dx, dy) => {
        let height = original + dy / (layout.scale || 1);
        if (layout.scale) {
            height = SKIN.playlistMin + Math.round((height - SKIN.playlistMin) / SKIN.step) * SKIN.step;
        }
        height = Math.min(1600, Math.max(layout.scale ? SKIN.playlistMin : NATIVE.playlistMin, Math.round(height)));
        if (height === heights[kind]) return;
        heights[kind] = height;
        changeHeight('playlist', sizeOf('playlist').height);
        refresh();
    });
}

// Prozor može da pomeri i sam MATE (Alt + miš); spojeni prozori idu za njim.
function watchExternalMoves(name) {
    let timer = null;
    windows[name].on('move', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            const win = windows[name];
            if (pointerTimer || !win || win.isDestroyed() || !rects[name]) return;
            const [x, y] = win.getPosition();
            const dx = x - rects[name].x;
            const dy = y - rects[name].y;
            if (!dx && !dy) return;
            const group = name === 'main' && layout.winamp
                ? [...dockedGroup('main', visibleRects()), ...NAMES.filter(item => !isVisible(item))] : [name];
            group.forEach(item => { rects[item].x += dx; rects[item].y += dy; });
            if (group.length > 1) refresh();
            saveSoon();
        }, 250);
    });
}

/* ---------- Pravljenje prozora ---------- */

function createMain(root) {
    loadState();
    const position = {};
    if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
        const rect = { x: saved.x, y: saved.y, width: 100, height: 40 };
        const area = workArea(rect);
        const inside = rect.x < area.x + area.width && rect.x + rect.width > area.x &&
            rect.y < area.y + area.height && rect.y >= area.y;
        if (inside) Object.assign(position, { x: saved.x, y: saved.y });
    }

    const win = new BrowserWindow({
        icon: path.join(root, 'build/icons/256x256.png'),
        ...NORMAL_SIZE, ...position,
        frame: false,
        resizable: false,
        autoHideMenuBar: true,
        backgroundColor: '#16202c',
        webPreferences: {
            preload: path.join(root, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    });
    windows.main = win;
    const [x, y] = win.getPosition();
    rects.main = { x, y, ...NORMAL_SIZE };

    // Dozvoljena su samo dva naša panela; sve ostalo se odbija.
    win.webContents.setWindowOpenHandler(({ url, frameName }) => {
        const name = frameName.replace(/^veggix-/, '');
        if (url !== 'about:blank' || !['equalizer', 'playlist'].includes(name)) return { action: 'deny' };
        return {
            action: 'allow',
            overrideBrowserWindowOptions: {
                parent: win, show: false, frame: false, resizable: false,
                skipTaskbar: true, autoHideMenuBar: true, backgroundColor: '#16202c',
                title: name === 'equalizer' ? 'Veggixamp Equalizer' : 'Veggixamp Playlist',
                width: NATIVE.width, height: NATIVE[name]
            }
        };
    });
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.webContents.on('did-create-window', (child, { frameName }) => {
        const name = frameName.replace(/^veggix-/, '');
        windows[name] = child;
        child.on('close', event => {
            if (quitting || win.isDestroyed()) return;
            event.preventDefault();
            win.webContents.send('panel-closed', name);
        });
        child.webContents.on('will-navigate', event => event.preventDefault());
        watchExternalMoves(name);
    });
    win.webContents.on('did-start-navigation', details => {
        if (!details.isMainFrame || details.isSameDocument) return;
        started = false;
        ['equalizer', 'playlist'].forEach(name => {
            if (windows[name] && !windows[name].isDestroyed()) windows[name].destroy();
            delete windows[name];
        });
    });
    win.on('close', () => {
        quitting = true;
        stopPointer();
        saveState();
    });
    watchExternalMoves('main');
    return win;
}

module.exports = { createMain, setLayout, startDrag, startResize, stopPointer, get: name => windows[name] };
