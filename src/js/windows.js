// Prozori Winamp Mode-a. Ekvilajzer i playlista su isti elementi kao u Normal Mode-u;
// samo se sele u svoje prozore i nazad.
let alwaysOnTop = false;
let skinView = null;
const skinSettings = { enabled: false, name: null, scale: window.screen.availHeight >= 900 ? 2 : 1 };
const playerRoot = document.querySelector('.player');
const sideDeck = document.querySelector('.side-deck');
const infoHeading = document.querySelector('.info-heading');
const panelElements = {
    main: document.querySelector('.main-deck'),
    equalizer: document.querySelector('.equalizer'),
    playlist: document.querySelector('.playlist')
};
const panelRoots = { main: playerRoot };

function ensurePanelWindow(name) {
    if (panelRoots[name]) return panelRoots[name];
    const child = window.open('about:blank', `veggix-${name}`);
    const page = child.document;
    page.title = `Veggixamp ${name}`;
    const style = page.createElement('link');
    style.rel = 'stylesheet';
    style.href = new URL('css/player.css', document.baseURI).href;
    page.head.append(style);
    const root = page.createElement('div');
    root.className = 'player winamp-mode';
    root.append(page.createElement('div'));
    root.firstChild.className = 'side-deck';
    page.body.append(root);
    bindDocument(page);
    bindPanel(root, name);
    panelRoots[name] = root;
    return root;
}

function hostModal(name) {
    const target = winampModeEnabled && panels[name] && !shaded[name] ? panelRoots[name] : playerRoot;
    if (target === playerRoot && winampModeEnabled && shaded.main) { shaded.main = false; updateWindowLayout(); }
    target.append($('playlist-modal'));
}

async function setWinampMode(enabled, persist = true) {
    winampModeEnabled = enabled === true;
    playerRoot.classList.toggle('winamp-mode', winampModeEnabled);
    winampModeButton.textContent = winampModeEnabled ? 'NORMAL' : 'WINAMP MODE: OFF';
    winampModeButton.setAttribute('aria-pressed', String(winampModeEnabled));

    if (winampModeEnabled) {
        ['equalizer', 'playlist'].forEach(name => {
            ensurePanelWindow(name).querySelector('.side-deck').append(panelElements[name]);
        });
        $('wa-footer').append(audioOutputControl);
    } else {
        removeSkin();
        sideDeck.append(panelElements.playlist, panelElements.equalizer);
        infoHeading.append(audioOutputControl);
        playerRoot.append($('playlist-modal'));
    }
    if (winampModeEnabled && skinSettings.enabled) await applySkin();

    applyBalance();
    marqueeText = '';
    updateWinampInfo();
    drawCurve();
    await updateWindowLayout();
    scrollToActiveTrack();
    if (persist) saveState();
}

async function updateWindowLayout() {
    Object.entries(panelRoots).forEach(([name, root]) => root.classList.toggle('shaded', winampModeEnabled && shaded[name]));
    $('toggle-eq').classList.toggle('active', panels.equalizer);
    $('toggle-playlist').classList.toggle('active', panels.playlist);
    try {
        await window.veggixamp.setLayout({
            winamp: winampModeEnabled,
            scale: skinView ? skinSettings.scale : 0,
            visible: { ...panels },
            shaded: { ...shaded }
        });
    } catch (error) {
        console.error('Cannot change window layout:', error);
    }
}
function togglePanel(name) {
    panels[name] = !panels[name];
    updateWindowLayout();
    saveState();
}
function toggleShade(name) {
    shaded[name] = !shaded[name];
    if (name === 'playlist' && !shaded.playlist) scrollToActiveTrack();
    updateWindowLayout();
    saveState();
}
function setAlwaysOnTop(enabled) {
    alwaysOnTop = enabled;
    window.veggixamp.setAlwaysOnTop(enabled);
}

/* ---------- Skinovi ---------- */

async function applySkin() {
    try {
        const skin = await SkinLoader.load(skinSettings.name);
        removeSkin();
        skinView = new SkinView(skin, panelRoots, skinSettings.scale);
        return true;
    } catch (error) {
        console.error('Cannot load skin:', error);
        removeSkin();
        skinSettings.enabled = false;
        showMessage('CANNOT LOAD SKIN', 4000);
        return false;
    }
}
function removeSkin() {
    if (!skinView) return;
    skinView.destroy();
    skinView = null;
    // Lista se iz skina vraća na svoje mesto, iznad dugmadi.
    $('wa-footer').before(playlistItems);
    marqueeText = '';
}
async function chooseSkin(name, enabled = true) {
    Object.assign(skinSettings, { name, enabled });
    if (!winampModeEnabled) { await setWinampMode(true); return; }
    if (enabled) await applySkin(); else removeSkin();
    updateWinampInfo();
    await updateWindowLayout();
    scrollToActiveTrack();
    saveState();
}
async function importSkin(path) {
    try {
        const name = await window.veggixamp.importSkin(path);
        if (name) await chooseSkin(name);
    } catch (error) {
        console.error(error);
        showMessage('NOT A CLASSIC WINAMP SKIN', 4000);
    }
}
function setSkinScale(scale) {
    skinSettings.scale = scale;
    skinView?.setScale(scale);
    updateWindowLayout();
    saveState();
}
function cycleSkinScale() {
    if (skinView) setSkinScale(skinSettings.scale === 1 ? 2 : 1);
}

let knownSkins = [];
function optionsMenu() {
    const active = skinSettings.enabled;
    return [
        { label: 'Skins', submenu: [
            { id: 'skin-none', label: 'Veggixamp (standard)', type: 'checkbox', checked: !active },
            { id: 'skin-base', label: 'Veggix Garden', type: 'checkbox', checked: active && skinSettings.name === null },
            ...knownSkins.map(name => ({
                id: `skin:${name}`, label: name.replace(/\.(wsz|zip)$/i, ''), type: 'checkbox',
                checked: active && skinSettings.name === name
            })),
            { type: 'separator' },
            { id: 'skin-load', label: 'Load skin (.wsz)…' }
        ] },
        { label: 'Skin size', enabled: active, submenu: [1, 2, 3].map(scale => ({
            id: `scale:${scale}`, label: `${scale}x`, type: 'checkbox', checked: skinSettings.scale === scale
        })) },
        { type: 'separator' },
        { id: 'toggle-eq', label: 'Equalizer', type: 'checkbox', checked: panels.equalizer },
        { id: 'toggle-playlist', label: 'Playlist', type: 'checkbox', checked: panels.playlist },
        { id: 'always-on-top', label: 'Always on top', type: 'checkbox', checked: alwaysOnTop },
        { id: 'remaining', label: 'Show remaining time', type: 'checkbox', checked: showRemaining },
        { label: 'Visualization', submenu: [['bars', 'Spectrum'], ['wave', 'Oscilloscope'], ['off', 'Off']].map(([id, label]) =>
            ({ id: `visualizer:${id}`, label, type: 'checkbox', checked: visualizerMode === id })) },
        { label: 'Audio output', submenu: [...audioOutputSelect.options].map(option => ({
            id: `output:${option.value}`, label: option.textContent, type: 'checkbox',
            checked: option.value === audioOutputSelect.value, enabled: !audioOutputSelect.disabled
        })) },
        { type: 'separator' },
        { id: 'add-files', label: 'Add files…' },
        { id: 'add-folder', label: 'Add folder…' },
        { id: 'normal-mode', label: 'Normal Mode' },
        { type: 'separator' },
        { id: 'close', label: 'Exit' }
    ];
}
async function openOptions(windowName) {
    knownSkins = await window.veggixamp.listSkins();
    await openMenu('options', windowName);
}
function setVisualizer(mode) {
    visualizerMode = mode;
    saveState();
}
Object.assign(commands, {
    'skin-none': () => chooseSkin(skinSettings.name, false),
    'skin-base': () => chooseSkin(null),
    'skin-load': () => importSkin(),
    'toggle-eq': () => togglePanel('equalizer'),
    'toggle-playlist': () => togglePanel('playlist'),
    'always-on-top': () => { setAlwaysOnTop(!alwaysOnTop); saveState(); },
    remaining: () => { showRemaining = !showRemaining; saveState(); },
    'normal-mode': () => setWinampMode(false),
    'next-visualizer': () => setVisualizer({ bars: 'wave', wave: 'off', off: 'bars' }[visualizerMode]),
    minimize: () => window.veggixamp.minimize(),
    close: () => window.veggixamp.close()
});
Object.assign(commandsWithValue, {
    skin: name => chooseSkin(name),
    scale: value => setSkinScale(Number(value)),
    visualizer: setVisualizer,
    output: value => {
        audioOutputSelect.value = value;
        audioOutputSelect.dispatchEvent(new Event('change'));
    },
    shade: toggleShade
});

/* ---------- Miš ---------- */

// Hvatanje pokazivača obezbeđuje da puštanje dugmeta stigne i van prozora.
function trackPointer(element, start) {
    element.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !start(event)) return;
        element.setPointerCapture(event.pointerId);
        const finish = () => {
            element.removeEventListener('pointerup', finish);
            element.removeEventListener('lostpointercapture', finish);
            window.veggixamp.endPointer();
        };
        element.addEventListener('pointerup', finish);
        element.addEventListener('lostpointercapture', finish);
    });
}
const titleBars = '.titlebar, .equalizer-header, .playlist-header';
function bindPanel(root, name) {
    trackPointer(root, event => {
        if (!winampModeEnabled) return false;
        const target = event.target;
        if (target.closest('.wa-resize')) { window.veggixamp.startResize(); return true; }
        if (target.closest('button, input, select, canvas, [data-act], .playlist-items, .playlist-modal')) return false;
        if (!target.closest(titleBars) && !target.closest('.skin')) return false;
        window.veggixamp.startDrag(name);
        return true;
    });
    root.addEventListener('dblclick', event => {
        // Posle hvatanja pokazivača meta događaja je ceo panel, pa se gleda položaj miša.
        const target = root.ownerDocument.elementFromPoint(event.clientX, event.clientY);
        if (winampModeEnabled && target?.closest(`${titleBars}, .skin-title`) && !target.closest('button, [data-act]')) toggleShade(name);
    });
    root.addEventListener('contextmenu', event => {
        if (!winampModeEnabled || event.target.closest('input[type="text"]')) return;
        event.preventDefault();
        openOptions(name);
    });
}

bindDocument(document);
bindPanel(playerRoot, 'main');
$('minimize').addEventListener('click', () => runCommand('minimize'));
$('close').addEventListener('click', () => runCommand('close'));
$('wa-menu').addEventListener('click', () => openOptions('main'));
$('wa-visualizer').addEventListener('click', () => runCommand('next-visualizer'));
$('toggle-eq').addEventListener('click', () => togglePanel('equalizer'));
$('toggle-playlist').addEventListener('click', () => togglePanel('playlist'));
document.querySelectorAll('[data-shade]').forEach(button =>
    button.addEventListener('click', () => toggleShade(button.dataset.shade)));
document.querySelectorAll('[data-hide]').forEach(button =>
    button.addEventListener('click', () => togglePanel(button.dataset.hide)));
winampModeButton.addEventListener('click', () => setWinampMode(!winampModeEnabled));
window.veggixamp.onPanelClosed(name => { if (panels[name]) togglePanel(name); });
