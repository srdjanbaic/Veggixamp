// LED cifre i vizualizator za Winamp Mode. Sve se crta na canvas elementima.
window.WinampDisplay = (() => {
    const LIT = '#a8ff8c';
    const UNLIT = 'rgba(168, 255, 140, .07)';
    const BAR_COUNT = 19;
    const ROWS = 10;

    // Segmenti redom: gore, gore desno, dole desno, dole, dole levo, gore levo, sredina.
    const SEGMENTS = {
        0: '1111110', 1: '0110000', 2: '1101101', 3: '1111001', 4: '0110011',
        5: '1011011', 6: '1011111', 7: '1110000', 8: '1111111', 9: '1111011'
    };

    function prepare(canvas) {
        const width = canvas.width;
        const height = canvas.height;
        const scale = Math.max(1, Math.ceil(window.devicePixelRatio || 1));
        canvas.width = width * scale;
        canvas.height = height * scale;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        const context = canvas.getContext('2d');
        context.scale(scale, scale);
        return { context, width, height };
    }

    function drawDigit(context, x, y, width, height, digit) {
        const t = 3;
        const half = (height - t) / 2;
        const shapes = [
            [x + t, y, width - 2 * t, t],
            [x + width - t, y + t, t, half - t],
            [x + width - t, y + half + t, t, half - t],
            [x + t, y + height - t, width - 2 * t, t],
            [x, y + half + t, t, half - t],
            [x, y + t, t, half - t],
            [x + t, y + half, width - 2 * t, t]
        ];
        const pattern = SEGMENTS[digit] || '0000000';
        shapes.forEach((shape, i) => {
            context.fillStyle = pattern[i] === '1' ? LIT : UNLIT;
            context.fillRect(...shape);
        });
    }

    function createClock(canvas) {
        const { context, width, height } = prepare(canvas);
        let last = '';
        return {
            draw(seconds, negative, visible) {
                const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
                const minutes = String(Math.min(999, Math.floor(total / 60))).padStart(2, '0');
                const digits = minutes + String(total % 60).padStart(2, '0');
                const key = `${digits}${negative}${visible}`;
                if (key === last) return;
                last = key;

                context.clearRect(0, 0, width, height);
                const digitWidth = digits.length > 4 ? 16 : 19;
                const step = digitWidth + 4;
                let x = width - digits.length * step - 6;
                context.fillStyle = negative && visible ? LIT : UNLIT;
                context.fillRect(x - 11, height / 2 - 1.5, 8, 3);
                [...digits].forEach((digit, i) => {
                    if (i === digits.length - 2) {
                        context.fillStyle = visible ? LIT : UNLIT;
                        context.fillRect(x, 9, 3, 3);
                        context.fillRect(x, 19, 3, 3);
                        x += 7;
                    }
                    drawDigit(context, x, 1, digitWidth, height - 2, visible ? digit : '');
                    x += step;
                });
            }
        };
    }

    const levels = new Array(BAR_COUNT).fill(0);
    const peaks = new Array(BAR_COUNT).fill(0);
    const speeds = new Array(BAR_COUNT).fill(0);
    let previousTime = 0;

    // Visine traka (0-1) i vrhovi koji ubrzano padaju; dele ih oba izgleda.
    function updateSpectrum(data, ranges, now) {
        const elapsed = Math.min(0.1, (now - previousTime) / 1000);
        previousTime = now;
        let active = false;
        for (let i = 0; i < BAR_COUNT; i++) {
            const [start, end] = ranges[i];
            let level = 0;
            for (let j = start; j < end; j++) level = Math.max(level, data[j]);
            // Donji deo skale je uglavnom šum, pa se ne prikazuje.
            level = Math.max(0, (level - 50) / 205);
            levels[i] = Math.max(level, levels[i] - elapsed * 2.5);
            if (levels[i] >= peaks[i]) { peaks[i] = levels[i]; speeds[i] = -0.15; }
            else {
                speeds[i] += elapsed * 0.9;
                peaks[i] = Math.max(0, peaks[i] - Math.max(0, speeds[i]) * elapsed);
            }
            if (levels[i] > 0 || peaks[i] > 0) active = true;
        }
        return { levels, peaks, active };
    }

    function createVisualizer(canvas) {
        const { context, width, height } = prepare(canvas);
        const colors = Array.from({ length: ROWS }, (_, row) => `hsl(${110 - 110 * Math.max(0, row - 2) / (ROWS - 3)}, 85%, 55%)`);
        const pitch = (width + 2) / BAR_COUNT;
        const barWidth = Math.floor(pitch - 2);
        let idle = '';

        return {
            draw({ mode, spectrum, wave }) {
                // Kada nema zvuka, prazan ekran se crta samo jednom.
                if (!spectrum.active && idle === mode) return;
                idle = spectrum.active ? '' : mode;
                context.clearRect(0, 0, width, height);
                if (mode === 'off') return;
                if (mode === 'wave') {
                    context.strokeStyle = LIT;
                    context.beginPath();
                    for (let x = 0; x < width; x++) {
                        const y = height / 2 + (wave[Math.floor(x * 1024 / width)] - 128) / 128 * height / 2;
                        if (x) context.lineTo(x, y); else context.moveTo(x, y);
                    }
                    context.stroke();
                    return;
                }
                for (let i = 0; i < BAR_COUNT; i++) {
                    const x = Math.round(i * pitch);
                    const lit = Math.round(spectrum.levels[i] * ROWS);
                    for (let row = 0; row < lit; row++) {
                        context.fillStyle = colors[row];
                        context.fillRect(x, height - 2 - row * 3, barWidth, 2);
                    }
                    if (spectrum.peaks[i] > 0.03) {
                        context.fillStyle = '#dce6f0';
                        context.fillRect(x, Math.max(0, height - 2 - spectrum.peaks[i] * ROWS * 3), barWidth, 1);
                    }
                }
            }
        };
    }

    return { BAR_COUNT, createClock, createVisualizer, updateSpectrum };
})();
