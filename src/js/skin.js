// Klasični Winamp 2 skinovi (.wsz). Položaji sličica prate javno poznat format skinova;
// tabela je upoređena sa projektom Webamp (MIT, github.com/captbaritone/webamp).
const SkinLoader = (() => {
    const SHEETS = ['main', 'titlebar', 'cbuttons', 'shufrep', 'volume', 'balance', 'posbar',
        'monoster', 'playpaus', 'numbers', 'nums_ex', 'text', 'eqmain', 'pledit'];
    const { toSkinText } = window.VeggixLib;

    const FONT = [
        'abcdefghijklmnopqrstuvwxyz"@   ',
        "0123456789….:()-'!_+\\/[]^&%,=$#",
        '   ?*'
    ];
    const glyphs = new Map();
    FONT.forEach((line, row) => [...line].forEach((letter, column) => {
        if (letter !== ' ') glyphs.set(letter, [column * 5, row * 6]);
    }));
    [['<', '['], ['>', ']'], ['{', '['], ['}', ']'], ['|', '!'], [';', ':'], ['~', '-']].forEach(([to, from]) => glyphs.set(to, glyphs.get(from)));

    async function decode(content, name) {
        const type = name.endsWith('.png') ? 'image/png' : 'image/bmp';
        const bitmap = await createImageBitmap(new Blob([content], { type }));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext('2d', { willReadFrequently: true }).drawImage(bitmap, 0, 0);
        const blob = await new Promise(resolve => canvas.toBlob(resolve));
        return { canvas, url: URL.createObjectURL(blob) };
    }
    const readText = content => new TextDecoder('windows-1252').decode(content);

    function parseColors(files) {
        const lines = readText(files['viscolor.txt']).split('\n')
            .map(line => line.match(/^\s*(\d+)\s*,?\s*(\d+)\s*,?\s*(\d+)/)).filter(Boolean)
            .map(match => `rgb(${match.slice(1, 4).join(',')})`);
        return Array.from({ length: 24 }, (_, i) => lines[i] || '#000');
    }
    function parsePlaylistStyle(files) {
        const style = { normal: '#00ff00', current: '#ffffff', normalbg: '#000000', selectedbg: '#0000c6', font: 'Arial' };
        readText(files['pledit.txt']).split(/\r?\n/).forEach(line => {
            const match = line.match(/^\s*(\w+)\s*=\s*"?([^"]*?)"?\s*$/);
            if (!match) return;
            const key = match[1].toLowerCase();
            if (key === 'font') { if (match[2]) style.font = match[2].replace(/[^\w \-]/g, ''); }
            else if (key in style && /^#?[0-9a-f]{6}/i.test(match[2])) style[key] = `#${match[2].replace('#', '').slice(0, 6)}`;
        });
        return style;
    }

    // Delovi koje skin nema uzimaju se iz ugrađenog osnovnog skina.
    async function load(name) {
        const base = await window.veggixamp.loadSkin(null);
        const own = name === null ? {} : await window.veggixamp.loadSkin(name);
        const files = { ...base, ...own };
        const find = (source, sheet) => [`${sheet}.bmp`, `${sheet}.png`].find(file => source[file]);
        const sheets = {};
        for (const sheet of SHEETS) {
            const candidates = [[own, sheet], ...(sheet === 'balance' ? [[own, 'volume']] : []),
                ...(sheet === 'nums_ex' ? [] : [[base, sheet]])];
            for (const [source, sheetName] of candidates) {
                const file = find(source, sheetName);
                if (!file) continue;
                try { sheets[sheet] = await decode(source[file], file); break; }
                catch (error) { console.warn(`Skin image ${file} is damaged:`, error.message); }
            }
        }
        return {
            sheets, colors: parseColors(files), playlist: parsePlaylistStyle(files),
            release: () => Object.values(sheets).forEach(sheet => URL.revokeObjectURL(sheet.url))
        };
    }

    function drawText(context, sheet, text, x, y) {
        for (const letter of toSkinText(text)) {
            const glyph = glyphs.get(letter);
            if (glyph) context.drawImage(sheet, glyph[0], glyph[1], 5, 6, x, y, 5, 6);
            x += 5;
        }
    }
    return { load, drawText, toSkinText };
})();

class SkinView {
    constructor(skin, roots, scale) {
        this.skin = skin;
        this.roots = roots;
        this.cleanup = [];
        this.views = {};
        this.sprites = new Map();
        this.texts = new Map();
        this.scale = scale;
        Object.keys(roots).forEach(name => {
            const root = roots[name];
            const view = this.element(root, 0, 0, 275, 116, 'skin');
            root.classList.add('skinned');
            this.views[name] = view;
        });
        this.buildMain();
        this.buildEqualizer();
        this.buildPlaylist();
        this.setScale(scale);
        ['main', 'equalizer', 'playlist'].forEach(name => this.watchFocus(name));
    }

    /* ---------- Pomoćne funkcije ---------- */

    listen(target, type, handler) {
        target.addEventListener(type, handler);
        this.cleanup.push(() => target.removeEventListener(type, handler));
    }
    element(parent, x, y, width, height, className = '', tag = 'div') {
        const node = parent.ownerDocument.createElement(tag);
        node.className = className;
        if (tag === 'canvas') { node.width = width; node.height = height; }
        Object.assign(node.style, { position: 'absolute', left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
        parent.append(node);
        return node;
    }
    paint(node, sheet, x, y) {
        const key = `${sheet} ${x} ${y}`;
        if (this.sprites.get(node) === key) return;
        this.sprites.set(node, key);
        const image = this.skin.sheets[sheet];
        node.style.backgroundImage = image ? `url("${image.url}")` : 'none';
        node.style.backgroundPosition = `${-x}px ${-y}px`;
        node.style.backgroundRepeat = 'no-repeat';
    }
    sprite(parent, x, y, width, height, sheet, sx, sy, className) {
        const node = this.element(parent, x, y, width, height, className);
        this.paint(node, sheet, sx, sy);
        return node;
    }
    // Dugme: normal i pressed vraćaju [list, x, y] ili null kada je slika već u pozadini.
    button(parent, x, y, width, height, action, title, normal = () => null, pressed = () => null) {
        const node = this.element(parent, x, y, width, height);
        node.dataset.act = '1';
        node.title = title;
        const show = down => {
            const image = down ? pressed() || normal() : normal();
            if (image) this.paint(node, ...image);
            else if (this.sprites.delete(node)) node.style.backgroundImage = 'none';
        };
        node.addEventListener('pointerdown', event => { if (event.button === 0) { node.held = true; show(true); } });
        ['pointerup', 'pointerleave'].forEach(type => node.addEventListener(type, () => { node.held = false; show(false); }));
        node.addEventListener('click', action);
        node.refresh = () => show(node.held);
        node.refresh();
        return node;
    }
    slider(parent, x, y, width, height, input, thumb, { vertical = false, title = '', offset = 0, resettable = false } = {}) {
        const node = this.element(parent, x, y, width, height);
        node.dataset.act = '1';
        node.title = title;
        const [thumbWidth, thumbHeight, sheet, normal, pressed] = thumb;
        const handle = this.sprite(node, vertical ? offset : 0, vertical ? 0 : offset, thumbWidth, thumbHeight, sheet, ...normal);
        const low = Number(input.min);
        const range = Number(input.max) - low;
        const length = vertical ? height - thumbHeight : width - thumbWidth;
        const move = event => {
            const box = node.getBoundingClientRect();
            const position = vertical
                ? 1 - ((event.clientY - box.top) / box.height * height - thumbHeight / 2) / length
                : ((event.clientX - box.left) / box.width * width - thumbWidth / 2) / length;
            input.value = low + Math.max(0, Math.min(1, position)) * range;
            input.dispatchEvent(new Event('input'));
        };
        node.addEventListener('pointerdown', event => {
            if (event.button !== 0) return;
            node.setPointerCapture(event.pointerId);
            node.held = true;
            this.paint(handle, sheet, ...pressed);
            move(event);
        });
        node.addEventListener('pointermove', event => { if (node.held) move(event); });
        ['pointerup', 'lostpointercapture'].forEach(type => node.addEventListener(type, () => {
            node.held = false;
            this.paint(handle, sheet, ...normal);
        }));
        if (resettable) node.addEventListener('dblclick', () => { input.value = 0; input.dispatchEvent(new Event('input')); });
        node.handle = handle;
        node.refresh = () => {
            const ratio = (Number(input.value) - low) / range;
            const place = `${Math.round((vertical ? 1 - ratio : ratio) * length)}px`;
            if (handle.style[vertical ? 'top' : 'left'] !== place) handle.style[vertical ? 'top' : 'left'] = place;
            return ratio;
        };
        return node;
    }
    text(canvas, value) {
        if (this.texts.get(canvas) === value) return;
        this.texts.set(canvas, value);
        const context = canvas.getContext('2d');
        context.clearRect(0, 0, canvas.width, canvas.height);
        if (this.skin.sheets.text) SkinLoader.drawText(context, this.skin.sheets.text.canvas, value, 0, 0);
    }
    watchFocus(name) {
        const page = this.roots[name].ownerDocument;
        const update = () => { this.focused[name] = page.hasFocus(); this.paintTitle(name); };
        this.focused ??= {};
        this.listen(page.defaultView, 'focus', update);
        this.listen(page.defaultView, 'blur', update);
        update();
    }
    paintTitle(name) {
        const on = this.focused?.[name] !== false;
        const compact = shaded[name];
        if (name === 'main') this.paint(this.mainTitle, 'titlebar', 27, compact ? (on ? 29 : 42) : (on ? 0 : 15));
        else if (name === 'equalizer') this.paint(this.eqTitle, 'eqmain', 0, on ? 134 : 149);
        else {
            const y = on ? 0 : 21;
            this.paint(this.plTop[0], 'pledit', 0, y);
            this.plTop[1].style.backgroundImage = `url("${this.tile(127, y, 25, 20)}")`;
            this.paint(this.plTop[2], 'pledit', 26, y);
            this.paint(this.plTop[3], 'pledit', 153, y);
        }
    }
    // Deo lista koji se ponavlja kao pločica.
    tile(x, y, width, height) {
        this.tiles ??= new Map();
        const key = `${x},${y}`;
        if (!this.tiles.has(key)) {
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            canvas.getContext('2d').drawImage(this.skin.sheets.pledit.canvas, -x, -y);
            this.tiles.set(key, canvas.toDataURL());
        }
        return this.tiles.get(key);
    }
    setScale(scale) {
        this.scale = scale;
        Object.values(this.views).forEach(view => { view.style.zoom = scale; });
        this.resizePlaylist();
    }

    /* ---------- Player ---------- */

    buildMain() {
        const main = this.views.main;
        const run = id => () => runCommand(id);
        this.paint(main, 'main', 0, 0);
        this.mainTitle = this.sprite(main, 0, 0, 275, 14, 'titlebar', 27, 0, 'skin-title');
        this.mainFull = this.element(main, 0, 14, 275, 102);
        const full = this.element(this.mainFull, 0, -14, 275, 116);
        full.style.pointerEvents = 'none';
        full.classList.add('skin-layer');

        this.button(main, 6, 3, 9, 9, () => openOptions('main'), 'Options and skins', () => ['titlebar', 0, 0], () => ['titlebar', 0, 9]);
        this.button(main, 244, 3, 9, 9, run('minimize'), 'Minimize', () => ['titlebar', 9, 0], () => ['titlebar', 9, 9]);
        this.shadeButton = this.button(main, 254, 3, 9, 9, () => toggleShade('main'), 'Compact view',
            () => ['titlebar', 0, shaded.main ? 27 : 18], () => ['titlebar', 9, shaded.main ? 27 : 18]);
        this.button(main, 264, 3, 9, 9, run('close'), 'Close', () => ['titlebar', 18, 0], () => ['titlebar', 18, 9]);

        // Smanjeni prikaz: vreme i dugmad nacrtana u samoj traci.
        this.mini = this.element(main, 0, 0, 275, 14, 'skin-layer');
        this.mini.style.pointerEvents = 'none';
        this.miniTime = this.element(this.mini, 127, 4, 30, 6, '', 'canvas');
        [[169, 8, previousButton, 'Previous'], [177, 10, playButton, 'Play'], [187, 10, pauseButton, 'Pause'],
            [197, 9, stopButton, 'Stop'], [206, 8, nextButton, 'Next'], [216, 9, openButton, 'Add files']]
            .forEach(([x, width, target, title]) => this.button(this.mini, x, 2, width, 10, () => target.click(), title));

        this.playState = this.sprite(full, 26, 28, 9, 9, 'playpaus', 18, 0);
        this.clock = this.element(full, 36, 26, 63, 13, '', 'canvas');
        this.clockButton = this.button(full, 36, 26, 63, 13, run('remaining'), 'Elapsed / remaining time');
        this.visualizer = this.element(full, 24, 43, 76, 16, '', 'canvas');
        this.button(full, 24, 43, 76, 16, run('next-visualizer'), 'Visualization');
        this.marquee = this.element(full, 111, 27, 154, 6, '', 'canvas');
        this.kbps = this.element(full, 111, 43, 15, 6, '', 'canvas');
        this.khz = this.element(full, 156, 43, 10, 6, '', 'canvas');
        this.mono = this.sprite(full, 212, 41, 27, 12, 'monoster', 29, 12);
        this.stereo = this.sprite(full, 239, 41, 29, 12, 'monoster', 0, 12);

        const volumeThumb = sheet => [14, 11, sheet, [15, 422], [0, 422]];
        this.volume = this.slider(full, 107, 57, 68, 13, volume, volumeThumb('volume'), { title: 'Volume', offset: 1 });
        this.balance = this.slider(full, 177, 57, 38, 13, balance, volumeThumb('balance'), { title: 'Balance (double-click: center)', offset: 1, resettable: true });
        this.position = this.slider(full, 16, 72, 248, 10, seek, [29, 10, 'posbar', [248, 0], [278, 0]], { title: 'Position' });
        this.paint(this.position, 'posbar', 0, 0);

        [[16, 23, 0, previousButton, 'Previous (Z)'], [39, 23, 23, playButton, 'Play (X)'], [62, 23, 46, pauseButton, 'Pause (C)'],
            [85, 23, 69, stopButton, 'Stop (V)'], [108, 22, 92, nextButton, 'Next (B)']]
            .forEach(([x, width, sx, target, title]) => this.button(full, x, 88, width, 18, () => target.click(), title,
                () => ['cbuttons', sx, 0], () => ['cbuttons', sx, 18]));
        this.button(full, 136, 89, 22, 16, () => openButton.click(), 'Add files (L)', () => ['cbuttons', 114, 0], () => ['cbuttons', 114, 16]);

        this.toggles = [
            this.button(full, 164, 89, 47, 15, () => shuffleButton.click(), 'Shuffle (S)',
                () => ['shufrep', 28, shuffleEnabled ? 30 : 0], () => ['shufrep', 28, shuffleEnabled ? 45 : 15]),
            this.button(full, 210, 89, 28, 15, () => repeatButton.click(), 'Repeat: off / all / one (R)',
                () => ['shufrep', 0, repeatMode !== 'off' ? 30 : 0], () => ['shufrep', 0, repeatMode !== 'off' ? 45 : 15]),
            this.button(full, 219, 58, 23, 12, () => togglePanel('equalizer'), 'Equalizer',
                () => ['shufrep', 0, panels.equalizer ? 73 : 61], () => ['shufrep', 46, panels.equalizer ? 73 : 61]),
            this.button(full, 242, 58, 23, 12, () => togglePanel('playlist'), 'Playlist',
                () => ['shufrep', 23, panels.playlist ? 73 : 61], () => ['shufrep', 69, panels.playlist ? 73 : 61]),
            this.shadeButton
        ];
    }

    drawClock(seconds, negative, visible) {
        let minutes = Math.floor(seconds / 60);
        let rest = Math.floor(seconds % 60);
        if (minutes > 99) { rest = minutes % 60; minutes = Math.floor(minutes / 60); }
        const digits = visible ? String(minutes).padStart(2, '0') + String(rest).padStart(2, '0') : '';
        const key = `${digits}${negative}`;
        if (this.lastClock === key) return;
        this.lastClock = key;
        const context = this.clock.getContext('2d');
        const extended = this.skin.sheets.nums_ex?.canvas;
        const image = extended || this.skin.sheets.numbers.canvas;
        context.clearRect(0, 0, 63, 13);
        if (negative && visible) {
            if (extended) context.drawImage(image, 99, 0, 9, 13, 0, 0, 9, 13);
            else context.drawImage(image, 20, 6, 5, 1, 2, 6, 5, 1);
        }
        [...digits].forEach((digit, i) => context.drawImage(image, digit * 9, 0, 9, 13, [12, 24, 42, 54][i], 0, 9, 13));
    }
    drawMarquee(now) {
        const text = SkinLoader.toSkinText(displayText());
        if (text !== this.marqueeSource) { this.marqueeSource = text; this.marqueeStart = now; }
        const scrolling = text.length * 5 > 154;
        const loop = `${text}  ***  `;
        const elapsed = Math.max(0, now - this.marqueeStart - 1500);
        const offset = scrolling ? Math.floor(elapsed / 40) % (loop.length * 5) : 0;
        const key = `${offset}|${text}`;
        if (this.lastMarquee === key) return;
        this.lastMarquee = key;
        const context = this.marquee.getContext('2d');
        context.clearRect(0, 0, 154, 6);
        SkinLoader.drawText(context, this.skin.sheets.text.canvas, scrolling ? loop + loop : text, -offset, 0);
    }
    drawVisualizer({ mode, spectrum, wave }) {
        if (!spectrum.active && this.visualizerIdle === mode) return;
        this.visualizerIdle = spectrum.active ? '' : mode;
        const context = this.visualizer.getContext('2d');
        const colors = this.skin.colors;
        context.clearRect(0, 0, 76, 16);
        if (mode === 'off') return;
        context.fillStyle = colors[0];
        context.fillRect(0, 0, 76, 16);
        context.fillStyle = colors[1];
        for (let y = 1; y < 16; y += 2) for (let x = 0; x < 76; x += 2) context.fillRect(x, y, 1, 1);
        if (mode === 'wave') {
            let previous = 8;
            for (let x = 0; x < 76; x++) {
                const y = Math.max(0, Math.min(15, Math.round(7.5 + (wave[Math.floor(x * 1024 / 76)] - 128) / 128 * 9)));
                context.fillStyle = colors[18 + Math.min(4, Math.floor(Math.abs(y - 7.5) / 1.7))];
                const from = x ? previous : y;
                context.fillRect(x, Math.min(from, y), 1, Math.abs(from - y) + 1);
                previous = y;
            }
            return;
        }
        spectrum.levels.forEach((level, i) => {
            const height = Math.round(level * 16);
            for (let y = 16 - height; y < 16; y++) {
                context.fillStyle = colors[2 + y];
                context.fillRect(i * 4, y, 3, 1);
            }
            const peak = Math.round(spectrum.peaks[i] * 16);
            if (peak > 0) {
                context.fillStyle = colors[23];
                context.fillRect(i * 4, 16 - peak, 3, 1);
            }
        });
    }

    /* ---------- Ekvilajzer ---------- */

    buildEqualizer() {
        const eq = this.views.equalizer;
        this.paint(eq, 'eqmain', 0, 0);
        this.eqTitle = this.sprite(eq, 0, 0, 275, 14, 'eqmain', 0, 134, 'skin-title');
        this.button(eq, 254, 3, 9, 9, () => toggleShade('equalizer'), 'Compact view');
        this.button(eq, 264, 3, 9, 9, () => togglePanel('equalizer'), 'Close', () => ['eqmain', 0, 116], () => ['eqmain', 0, 125]);
        this.toggles.push(this.button(eq, 14, 18, 26, 12, toggleEqualizer, 'Equalizer on / off',
            () => ['eqmain', equalizerOn ? 69 : 10, 119], () => ['eqmain', equalizerOn ? 187 : 128, 119]));
        this.sprite(eq, 40, 18, 32, 12, 'eqmain', 36, 119);
        this.button(eq, 217, 18, 44, 12, () => openMenu('presets', 'equalizer'), 'Presets', () => ['eqmain', 224, 164], () => ['eqmain', 224, 176]);
        this.graph = this.element(eq, 86, 17, 113, 19, '', 'canvas');
        const thumb = [11, 11, 'eqmain', [0, 164], [0, 176]];
        const options = { vertical: true, offset: 1, resettable: true };
        this.bands = [
            this.slider(eq, 21, 38, 14, 63, preamp, thumb, { ...options, title: 'Preamp (double-click: 0)' }),
            ...eqControls.map((control, i) => this.slider(eq, 78 + i * 18, 38, 14, 63, control.input, thumb,
                { ...options, title: `${control.frequency} Hz (double-click: 0)` }))
        ];
    }
    drawEqualizer() {
        this.bands.forEach(band => {
            const frame = Math.round(band.refresh() * 27);
            this.paint(band, 'eqmain', 13 + frame % 14 * 15, 164 + Math.floor(frame / 14) * 65);
        });
        if (this.lastCurve === curveResponse && this.lastEqualizerOn === equalizerOn) return;
        this.lastCurve = curveResponse;
        this.lastEqualizerOn = equalizerOn;
        const context = this.graph.getContext('2d');
        const sheet = this.skin.sheets.eqmain.canvas;
        context.clearRect(0, 0, 113, 19);
        context.drawImage(sheet, 0, 294, 113, 19, 0, 0, 113, 19);
        let previous = null;
        for (let x = 0; x < 113; x++) {
            const y = Math.max(0, Math.min(18, Math.floor(curveY(x / 113, 19))));
            const from = previous ?? y;
            for (let row = Math.min(from, y); row <= Math.max(from, y); row++) context.drawImage(sheet, 115, 294 + row, 1, 1, x, row, 1, 1);
            previous = y;
        }
    }

    /* ---------- Playlista ---------- */

    buildPlaylist() {
        const view = this.views.playlist;
        const { normal, current, normalbg, selectedbg, font } = this.skin.playlist;
        view.classList.add('skin-playlist');
        Object.entries({ normal, current, normalbg, selectedbg }).forEach(([key, value]) => view.style.setProperty(`--pl-${key}`, value));
        view.style.setProperty('--pl-font', `"${font}"`);

        this.plTop = [
            this.element(view, 0, 0, 25, 20, 'skin-title'), this.element(view, 25, 0, 225, 20, 'skin-title'),
            this.element(view, 87, 0, 100, 20, 'skin-title'), this.element(view, 250, 0, 25, 20, 'skin-title')
        ];
        this.button(view, 254, 3, 9, 9, () => toggleShade('playlist'), 'Compact view');
        this.button(view, 264, 3, 9, 9, () => togglePanel('playlist'), 'Close', () => null, () => ['pledit', 52, 42]);

        this.left = this.element(view, 0, 20, 12, 58);
        this.left.style.backgroundImage = `url("${this.tile(0, 42, 12, 29)}")`;
        this.right = this.element(view, 255, 20, 20, 58);
        this.right.style.backgroundImage = `url("${this.tile(31, 42, 20, 29)}")`;
        this.list = this.element(view, 12, 20, 243, 58, 'skin-list');
        this.list.append(playlistItems);
        this.scrollHandle = this.button(this.right, 5, 0, 8, 18, () => {}, 'Scroll', () => ['pledit', 52, 53], () => ['pledit', 61, 53]);
        this.right.dataset.act = '1';
        this.right.addEventListener('pointerdown', event => {
            this.right.setPointerCapture(event.pointerId);
            this.scrolling = true;
            this.dragScroll(event);
        });
        this.right.addEventListener('pointermove', event => { if (this.scrolling) this.dragScroll(event); });
        ['pointerup', 'lostpointercapture'].forEach(type => this.right.addEventListener(type, () => {
            this.scrolling = false;
            this.scrollHandle.held = false;
            this.scrollHandle.refresh();
        }));

        this.bottom = this.element(view, 0, 78, 275, 38);
        this.sprite(this.bottom, 0, 0, 125, 38, 'pledit', 0, 72);
        const corner = this.sprite(this.bottom, 125, 0, 150, 38, 'pledit', 126, 72);
        [['add', 14, 'Add'], ['remove', 43, 'Remove'], ['select', 72, 'Select'], ['misc', 101, 'Sort and other']].forEach(([name, x, title]) =>
            this.button(this.bottom, x, 8, 22, 18, () => openMenu(name, 'playlist'), title));
        this.button(this.bottom, 231, 8, 22, 18, () => openMenu('list', 'playlist'), 'Playlists');
        this.totals = this.element(corner, 7, 10, 90, 6, '', 'canvas');
        this.plTime = this.element(corner, 66, 23, 30, 6, '', 'canvas');
        [previousButton, playButton, pauseButton, stopButton, nextButton, openButton].forEach((target, i) =>
            this.button(corner, 3 + i * 10, 22, 10, 10, () => target.click(), target.title));
        const grip = this.element(this.bottom, 255, 18, 20, 20, 'wa-resize');
        grip.title = 'Drag to resize';

        this.listen(playlistItems, 'scroll', () => this.placeScrollHandle());
        this.listen(this.roots.playlist.ownerDocument.defaultView, 'resize', () => this.resizePlaylist());
    }
    resizePlaylist() {
        const inner = this.roots.playlist.ownerDocument.defaultView.innerHeight;
        if (shaded.playlist || inner < 100) return;
        const height = Math.max(116, Math.round(inner / this.scale));
        const middle = height - 58;
        this.views.playlist.style.height = `${height}px`;
        [this.left, this.right, this.list].forEach(node => { node.style.height = `${middle}px`; });
        this.bottom.style.top = `${height - 38}px`;
        this.placeScrollHandle();
    }
    placeScrollHandle() {
        const range = playlistItems.scrollHeight - playlistItems.clientHeight;
        const travel = parseFloat(this.right.style.height) - 18;
        this.scrollHandle.style.top = `${range > 0 ? Math.round(playlistItems.scrollTop / range * travel) : 0}px`;
    }
    dragScroll(event) {
        const box = this.right.getBoundingClientRect();
        const height = parseFloat(this.right.style.height);
        const position = ((event.clientY - box.top) / box.height * height - 9) / (height - 18);
        playlistItems.scrollTop = Math.max(0, Math.min(1, position)) * (playlistItems.scrollHeight - playlistItems.clientHeight);
    }
    playlistTotals() {
        const sum = tracks => tracks.reduce((total, track) => total + (track.duration || 0), 0);
        return `${formatLongTime(sum([...selectedTracks]))}/${formatLongTime(sum(playlist))}`;
    }

    /* ---------- Osvežavanje ---------- */

    draw(picture, now) {
        const track = playlist[currentIndex];
        const negative = showRemaining && Number.isFinite(audio.duration);
        const seconds = Math.max(0, negative ? Math.ceil(audio.duration - audio.currentTime) : audio.currentTime);
        const stopped = playbackState !== 'PLAYING' && playbackState !== 'PAUSED';
        const visible = !stopped && (playbackState !== 'PAUSED' || now % 1000 < 600);
        const time = stopped ? '' : `${negative ? '-' : ' '}${formatTime(seconds)}`;

        if (this.compact !== shaded.main) {
            this.compact = shaded.main;
            this.mainFull.style.display = shaded.main ? 'none' : '';
            this.mini.style.display = shaded.main ? '' : 'none';
        }
        ['main', 'equalizer', 'playlist'].forEach(name => {
            this.titles ??= {};
            if (this.titles[name] !== shaded[name]) {
                this.titles[name] = shaded[name];
                this.paintTitle(name);
                if (name === 'playlist') this.resizePlaylist();
            }
        });
        this.toggles.forEach(button => button.refresh());
        if (shaded.main) this.text(this.miniTime, time);
        else {
            this.paint(this.playState, 'playpaus', { PLAYING: 0, PAUSED: 9 }[playbackState] ?? 18, 0);
            this.drawClock(seconds, negative, visible);
            this.drawMarquee(now);
            this.drawVisualizer(picture);
            this.text(this.kbps, track ? String(currentKbps() || '').padStart(3).slice(0, 3) : '');
            this.text(this.khz, track?.khz ? String(track.khz).padStart(2) : '');
            this.paint(this.mono, 'monoster', 29, track?.channels === 1 ? 0 : 12);
            this.paint(this.stereo, 'monoster', 0, track?.channels > 1 ? 0 : 12);
            this.paint(this.volume, 'volume', 0, Math.round(this.volume.refresh() * 27) * 15);
            this.balance.refresh();
            this.paint(this.balance, 'balance', 9, Math.round(Math.abs(Number(balance.value)) / 100 * 27) * 15);
            this.position.refresh();
            this.position.handle.style.display = stopped ? 'none' : '';
        }
        if (panels.equalizer && !shaded.equalizer) this.drawEqualizer();
        if (panels.playlist && !shaded.playlist) {
            this.text(this.plTime, time);
            if (now - (this.lastTotals || -1000) > 500) {
                this.lastTotals = now;
                this.text(this.totals, this.playlistTotals());
                this.placeScrollHandle();
            }
        }
    }

    destroy() {
        this.cleanup.forEach(undo => undo());
        if (this.list.contains(playlistItems)) playlistItems.remove();
        Object.entries(this.views).forEach(([name, view]) => {
            view.remove();
            this.roots[name].classList.remove('skinned');
        });
        this.skin.release();
    }
}
