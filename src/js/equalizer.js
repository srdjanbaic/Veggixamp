// Ekvilajzer: 10 opsega, PREAMP, preseti i kriva. Vrednosti čuvaju klizači.
let userPresets = [];
const preamp = $('eq-preamp');

// [60, 170, 310, 600, 1K, 3K, 6K, 12K, 14K, 16K]
const builtInPresets = [
    { name: 'Flat', bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    { name: 'Rock', bands: [5, 4, 2, -1, -2, 1, 3, 5, 5, 5] },
    { name: 'Pop', bands: [-1, 2, 4, 4, 2, 0, -1, -1, -1, -1] },
    { name: 'Dance', bands: [6, 5, 2, 0, -1, -2, 0, 2, 3, 3] },
    { name: 'Techno', bands: [6, 4, 0, -3, -2, 0, 4, 6, 6, 5] },
    { name: 'Hip-Hop', bands: [6, 5, 1, 2, -1, -1, 1, 0, 1, 2] },
    { name: 'Metal', bands: [5, 3, 0, -3, -3, 0, 3, 4, 4, 3] },
    { name: 'Jazz', bands: [3, 2, 1, 2, -1, -1, 0, 1, 2, 3] },
    { name: 'Classical', bands: [3, 2, 1, 0, 0, 0, -1, -2, -2, -3] },
    { name: 'Folk', bands: [2, 3, 2, 1, 2, 2, 2, 1, 1, 0] },
    { name: 'Vocal', bands: [-3, -2, 0, 3, 4, 4, 2, 0, -1, -2] },
    { name: 'Bass Boost', bands: [8, 6, 4, 1, 0, 0, 0, 0, 0, 0] },
    { name: 'Treble Boost', bands: [0, 0, 0, 0, 0, 1, 4, 6, 7, 7] },
    { name: 'Headphones', bands: [3, 4, 2, -1, -1, 1, 2, 4, 4, 4] },
    { name: 'Small Speakers', bands: [-4, 3, 5, 3, 1, 0, 2, 3, 3, 2] },
    { name: 'Night', bands: [-6, -4, -1, 1, 2, 2, 1, -1, -2, -3] }
];

const curveFrequencies = Float32Array.from({ length: 226 }, (_, i) => 20 * Math.pow(1000, i / 225));
let curveResponse = new Float32Array(curveFrequencies.length).fill(1);

function calculateResponse() {
    const total = new Float32Array(curveFrequencies.length).fill(1);
    const magnitude = new Float32Array(curveFrequencies.length);
    const phase = new Float32Array(curveFrequencies.length);
    probeFilters.forEach((filter, index) => {
        filter.gain.value = Number(eqControls[index].input.value);
        filter.getFrequencyResponse(curveFrequencies, magnitude, phase);
        magnitude.forEach((value, i) => { if (Number.isFinite(value)) total[i] *= value; });
    });
    return total;
}

const signed = value => value > 0 ? `+${value}` : String(value);

function updateEqualizer() {
    const boost = Number(preamp.value);
    eqControls.forEach((control, index) => {
        const value = Number(control.input.value);
        equalizerFilters[index]?.gain.setTargetAtTime(equalizerOn ? value : 0, audioContext.currentTime, 0.015);
        control.label.textContent = signed(value);
    });
    $('eq-value-preamp').textContent = signed(boost);
    $('eq-on').classList.toggle('active', equalizerOn);
    curveResponse = calculateResponse();

    if (preGain) {
        // Stišava ulaz tačno onoliko koliko ekvilajzer najviše pojačava, da ne dođe do izobličenja.
        const headroom = 1 / Math.max(1, ...curveResponse);
        const gain = equalizerOn ? headroom * Math.pow(10, boost / 20) : 1;
        preGain.gain.setTargetAtTime(gain, audioContext.currentTime, 0.015);
        setLimiter(equalizerOn && boost > 0);
    }
    drawCurve();
    saveStateSoon();
}

let limiterActive = false;
function setLimiter(active) {
    if (!limiter || active === limiterActive) return;
    limiterActive = active;
    limiter.output.disconnect();
    limiter.disconnect();
    if (active) limiter.output.connect(limiter).connect(audioContext.destination);
    else limiter.output.connect(audioContext.destination);
}

function drawCurve() {
    const canvas = $('eq-curve');
    const context = canvas.getContext('2d');
    const { width, height } = canvas;
    context.clearRect(0, 0, width, height);
    context.fillStyle = 'rgba(168, 255, 140, .18)';
    context.fillRect(0, height / 2, width, 1);
    context.strokeStyle = equalizerOn ? '#a8ff8c' : '#4c6b4a';
    context.lineWidth = 1.5;
    context.beginPath();
    for (let x = 0; x < width; x++) {
        const y = curveY(x / width, height);
        if (x) context.lineTo(x, y); else context.moveTo(x, y);
    }
    context.stroke();
}
// Visina krive na datom delu širine (0-1), za opseg od -15 do +15 dB.
function curveY(position, height) {
    const i = Math.min(curveResponse.length - 1, Math.floor(position * curveResponse.length));
    const decibels = 20 * Math.log10(curveResponse[i]);
    return Math.max(0.5, Math.min(height - 0.5, height / 2 - decibels / 15 * (height / 2)));
}

function setBands(bands, preampValue) {
    eqControls.forEach((control, i) => { control.input.value = bands[i]; });
    if (Number.isFinite(preampValue)) preamp.value = preampValue;
    updateEqualizer();
}
function toggleEqualizer() {
    equalizerOn = !equalizerOn;
    updateEqualizer();
    showMessage(equalizerOn ? 'EQUALIZER ON' : 'EQUALIZER OFF');
}
function saveUserPreset(name) {
    userPresets = userPresets.filter(item => item.name !== name);
    userPresets.push({ name, bands: eqControls.map(control => Number(control.input.value)), preamp: Number(preamp.value) });
    saveState();
    showMessage(`PRESET SAVED: ${name}`);
}
function applyPreset(preset) {
    if (!preset) return;
    equalizerOn = true;
    setBands(preset.bands, preset.preamp);
    showMessage(`EQ: ${preset.name}`);
}
const sameBands = preset => preset.bands.every((value, i) => value === Number(eqControls[i].input.value));

function presetMenu() {
    const items = builtInPresets.map((preset, i) =>
        ({ id: `preset:${i}`, label: preset.name, type: 'checkbox', checked: sameBands(preset) }));
    if (userPresets.length) {
        items.push({ type: 'separator' }, ...userPresets.map((preset, i) =>
            ({ id: `user-preset:${i}`, label: preset.name, type: 'checkbox', checked: sameBands(preset) })));
    }
    items.push({ type: 'separator' }, { id: 'preset-save', label: 'Save current as…' });
    if (userPresets.length) {
        items.push({ label: 'Delete', submenu: userPresets.map((preset, i) => ({ id: `preset-delete:${i}`, label: preset.name })) });
    }
    return items;
}

[preamp, ...eqControls.map(control => control.input)].forEach(input => {
    input.addEventListener('input', updateEqualizer);
    input.addEventListener('dblclick', () => { input.value = 0; updateEqualizer(); });
});
$('eq-reset').addEventListener('click', () => {
    setBands(new Array(10).fill(0), 0);
    showMessage('EQUALIZER RESET');
});
$('eq-on').addEventListener('click', toggleEqualizer);
