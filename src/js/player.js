const { formatTime, fileFormat, bandRanges, ShuffleOrder } = window.VeggixLib;
const audio = document.getElementById('audio');
const $ = id => document.getElementById(id);

const playButton = $('play');
const pauseButton = $('pause');
const stopButton = $('stop');
const openButton = $('open');
const previousButton = $('previous');
const nextButton = $('next');
const seek = $('seek');
const volume = $('volume');
const trackTitle = $('track-title');
const trackTime = $('track-time');
const status = document.querySelector('.status');
const playlistItems = $('playlist-items');
const playlistCount = $('playlist-count');
const shuffleButton = $('shuffle');
const repeatButton = $('repeat');
const resetEqButton = $('eq-reset');
const playlistSelect = $('playlist-select');
const audioOutputSelect = $('audio-output');
const winampModeButton = $('winamp-mode');
const balance = $('balance');
const marquee = $('wa-marquee');
const winampClock = WinampDisplay.createClock($('wa-time'));
const winampVisualizer = WinampDisplay.createVisualizer($('wa-visualizer'));
const visualizerBars = [...document.querySelectorAll('.visualizer span')];

const eqFrequencies = [250, 1000, 4000, 12000];
const eqControls = eqFrequencies.map(frequency => ({
    frequency,
    input: $(`eq-${frequency}`),
    label: $(`eq-value-${frequency}`)
}));
const masterEq = $('eq-master');

let playlists = [{ id: makeId(), name: 'Default', tracks: [], currentIndex: -1 }];
let activePlaylistId = playlists[0].id;
let playlist = playlists[0].tracks;
let currentIndex = -1;
let shuffleEnabled = false;
let repeatMode = 'off';
let currentLoadId = 0;
let audioContext = null;
let selectedAudioOutputId = 'default';
let activeAudioOutputId = 'default';
let winampModeEnabled = false;
let sourceNode = null;
let analyser = null;
let masterGain = null;
let equalizerFilters = [];
let frequencyData = null;
let modalMode = 'new';
let preGain = null;
let probeFilters = [];
let pendingIndex = null;
let playbackState = 'READY';
let playbackConfirmed = false;
let messageTimer = null;
let saveTimer = null;
let visualizerRanges = [];
let winampRanges = [];
let balanceSplitter = null;
let balanceLeft = null;
let balanceRight = null;
let showRemaining = false;
let currentFileSize = 0;
let marqueeText = '';
let messageText = '';
let selectedTrack = null;
const panels = { equalizer: true, playlist: true };
const shuffleOrder = new ShuffleOrder();
const missingPaths = new Set();

function makeId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}
function activePlaylist() {
    return playlists.find(item => item.id === activePlaylistId) || playlists[0];
}
function syncActivePlaylist() {
    const active = activePlaylist();
    active.tracks = playlist;
    active.currentIndex = currentIndex;
}
function updateWindowTrackTitle() {
    const track = playlist[currentIndex];

    const title = track
        ? `${String(currentIndex + 1).padStart(2, '0')} – ${track.name}`
        : 'Veggixamp Classic';

    window.veggixamp.setTrackTitle(title);
}

const stateDescriptions = {
    PLAYING: 'Audio is currently playing.',
    PAUSED: 'Playback is paused.'
};

// Stvarno stanje reprodukcije. Menja se samo kada se menja i zvuk.
function setPlayback(state) {
    playbackState = state;
    $('info-playback').textContent = state;
    if (!messageTimer) showPlaybackState();
    $('wa-state').textContent = { PLAYING: '▶', PAUSED: 'Ⅱ' }[state] || '■';
}
function showPlaybackState() {
    status.textContent = playbackState === 'READY' ? 'READY TO PLAY' : playbackState;
    if (stateDescriptions[playbackState]) $('info-summary').textContent = stateDescriptions[playbackState];
    else updateSummary();
}
// Kratko obaveštenje; posle njega se vraća prikaz stanja.
function showMessage(text, duration = 2500) {
    clearTimeout(messageTimer);
    messageText = text;
    updateMarquee();
    status.textContent = text;
    $('info-summary').textContent = text;
    messageTimer = setTimeout(() => {
        messageTimer = null;
        messageText = '';
        updateMarquee();
        showPlaybackState();
    }, duration);
}
// Dugačak naziv klizi; obaveštenja ga privremeno zamenjuju.
function updateMarquee() {
    const track = playlist[currentIndex];
    const duration = Number.isFinite(audio.duration) ? ` (${formatTime(audio.duration)})` : '';
    const text = messageText || (track ? `${currentIndex + 1}. ${track.name}${duration}` : 'VEGGIXAMP CLASSIC');
    if (text === marqueeText || !winampModeEnabled) return;
    marqueeText = text;

    const content = marquee.firstElementChild;
    content.getAnimations().forEach(animation => animation.cancel());
    content.textContent = text;
    if (content.offsetWidth <= marquee.clientWidth - 10) return;
    content.textContent = `${text}  ***  `;
    const distance = content.offsetWidth;
    content.textContent += content.textContent;
    content.animate(
        [{ transform: 'translateX(0)' }, { transform: `translateX(-${distance}px)` }],
        { duration: distance / 35 * 1000, iterations: Infinity, delay: 1500 }
    );
}
function updateWinampInfo() {
    const track = playlist[currentIndex];
    const kbps = currentFileSize && Number.isFinite(audio.duration) && audio.duration > 0
        ? Math.round(currentFileSize * 8 / audio.duration / 1000) : 0;
    $('wa-kbps').textContent = track && kbps ? kbps : '---';
    $('wa-format').textContent = track ? fileFormat(track.name) : '---';
    $('wa-position').textContent = `${currentIndex + 1}/${playlist.length}`;
    updateMarquee();
}
function drawWinampClock(now) {
    const remaining = showRemaining && Number.isFinite(audio.duration);
    const seconds = remaining ? Math.ceil(audio.duration - audio.currentTime) : audio.currentTime;
    const visible = playbackState !== 'PAUSED' || now % 1000 < 600;
    winampClock.draw(seconds, remaining, visible);
}
$('wa-time').addEventListener('click', () => {
    showRemaining = !showRemaining;
    saveState();
});
function updateSummary() {
    $('info-summary').textContent = playlist.length
        ? `${playlist.length} track(s) in this playlist`
        : 'Add audio files with OPEN to begin.';
}
function updateInfo() {
    const track = playlist[currentIndex];
    $('info-track').textContent = track ? track.name : 'No track selected';
    $('info-format').textContent = track ? fileFormat(track.name) : '---';
    $('info-duration').textContent = formatTime(audio.duration);
    $('info-playlist').textContent = activePlaylist().name;
    if (!messageTimer) showPlaybackState();
    updateWinampInfo();
}
function initializeAudioSystem() {
    try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) throw new Error('Web Audio API is not supported');
        audioContext = new AudioContextClass({ latencyHint: 'playback' });
        sourceNode = audioContext.createMediaElementSource(audio);
        const settings = [
            { type: 'peaking', frequency: 250, Q: 1 },
            { type: 'peaking', frequency: 1000, Q: 1 },
            { type: 'peaking', frequency: 4000, Q: 1 },
            { type: 'highshelf', frequency: 12000 }
        ];
        equalizerFilters = settings.map(setting => {
            const filter = audioContext.createBiquadFilter();
            filter.type = setting.type;
            filter.frequency.value = setting.frequency;
            if (setting.Q) filter.Q.value = setting.Q;
            filter.gain.value = 0;
            return filter;
        });
        // Kopije filtera služe samo za računanje ukupnog pojačanja ekvilajzera.
        const probeContext = new OfflineAudioContext(1, 1, audioContext.sampleRate);
        probeFilters = settings.map(setting => {
            const filter = probeContext.createBiquadFilter();
            filter.type = setting.type;
            filter.frequency.value = setting.frequency;
            if (setting.Q) filter.Q.value = setting.Q;
            return filter;
        });
        preGain = audioContext.createGain();
        masterGain = audioContext.createGain();
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.8;

        sourceNode.connect(preGain);
        preGain.connect(equalizerFilters[0]);
        for (let i = 0; i < equalizerFilters.length - 1; i++) {
            equalizerFilters[i].connect(equalizerFilters[i + 1]);
        }
        const equalizerOutput = equalizerFilters[equalizerFilters.length - 1];
        equalizerOutput.connect(masterGain);
        // Balans: mono se prvo širi na dva kanala, pa svaki ima svoje pojačanje.
        masterGain.channelCount = 2;
        masterGain.channelCountMode = 'explicit';
        balanceSplitter = audioContext.createChannelSplitter(2);
        balanceLeft = audioContext.createGain();
        balanceRight = audioContext.createGain();
        const balanceMerger = audioContext.createChannelMerger(2);
        masterGain.connect(balanceSplitter);
        balanceSplitter.connect(balanceLeft, 0).connect(balanceMerger, 0, 0);
        balanceSplitter.connect(balanceRight, 1).connect(balanceMerger, 0, 1);
        balanceMerger.connect(audioContext.destination);
        // Vizualizator se napaja pre jačine zvuka, pa ne zavisi od nje.
        equalizerOutput.connect(analyser);
        frequencyData = new Uint8Array(analyser.frequencyBinCount);
        winampRanges = bandRanges(WinampDisplay.BAR_COUNT, frequencyData.length, audioContext.sampleRate);
        visualizerRanges = bandRanges(visualizerBars.length, frequencyData.length, audioContext.sampleRate);
        // Saved settings are applied later by restoreState().
    } catch (error) {
        console.error('Audio system initialization error:', error);
        showMessage('AUDIO SYSTEM ERROR', 10000);
    }
}
// Podrazumevani uređaj se u Web Audio API-ju označava praznim ID-jem.
function setAudioSink(deviceId) {
    return audioContext.setSinkId(deviceId === 'default' ? '' : deviceId);
}
async function loadAudioOutputDevices(preferredId = selectedAudioOutputId) {
    if (!audioOutputSelect) return;

    if (!navigator.mediaDevices?.enumerateDevices ||
        !audioContext || typeof audioContext.setSinkId !== 'function') {
        audioOutputSelect.innerHTML = '<option value="default">Selection unavailable</option>';
        audioOutputSelect.disabled = true;
        return;
    }

    try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const outputs = devices.filter(device => device.kind === 'audiooutput');

        audioOutputSelect.innerHTML = '';

        if (!outputs.length) {
            audioOutputSelect.innerHTML = '<option value="default">No outputs found</option>';
            audioOutputSelect.disabled = true;
            return;
        }

        outputs.forEach((device, index) => {
            const option = document.createElement('option');
            option.value = device.deviceId || 'default';
            option.textContent = device.label ||
                (device.deviceId === 'default' ? 'Default output' : `Audio output ${index + 1}`);
            audioOutputSelect.appendChild(option);
        });

        audioOutputSelect.disabled = false;

        const defaultDevice = outputs.find(device => device.deviceId === 'default') || outputs[0];
        const requestedDevice = outputs.find(device => device.deviceId === preferredId);
        const target = requestedDevice || defaultDevice;

        try {
            await setAudioSink(target.deviceId || 'default');
            // Sačuvani izbor ostaje zapamćen i kada uređaj trenutno nije priključen.
            selectedAudioOutputId = preferredId;
            activeAudioOutputId = target.deviceId || 'default';
            audioOutputSelect.value = activeAudioOutputId;
        } catch (error) {
            console.error('Cannot select audio output:', error);

            if (target !== defaultDevice) {
                await setAudioSink(defaultDevice.deviceId || 'default');
                activeAudioOutputId = defaultDevice.deviceId || 'default';
                audioOutputSelect.value = activeAudioOutputId;
            } else {
                throw error;
            }
        }
    } catch (error) {
        console.error('Cannot enumerate audio outputs:', error);
        audioOutputSelect.innerHTML = '<option value="default">Output unavailable</option>';
        audioOutputSelect.disabled = true;
    }
}

audioOutputSelect?.addEventListener('change', async () => {
    const requestedId = audioOutputSelect.value;

    try {
        await setAudioSink(requestedId);
        selectedAudioOutputId = requestedId;
        saveState();
        activeAudioOutputId = requestedId;
    } catch (error) {
        console.error('Audio output change failed:', error);
        audioOutputSelect.value = activeAudioOutputId;
        showMessage('OUTPUT CHANGE FAILED');
    }
});

navigator.mediaDevices?.addEventListener?.('devicechange', () => {
    loadAudioOutputDevices(selectedAudioOutputId);
});

async function resumeAudioContext() {
    if (audioContext && audioContext.state === 'suspended') {
        try { await audioContext.resume(); } catch (error) { console.error(error); }
    }
}
// Klizači okidaju mnogo događaja, pa se snima tek kada se smire.
function saveStateSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveState, 300);
}
window.addEventListener('pagehide', () => { if (saveTimer) saveState(); });
function saveState() {
    clearTimeout(saveTimer);
    saveTimer = null;
    syncActivePlaylist();
    const state = {
        version: 2, playlists, activePlaylistId,
        volume: Number(volume.value), shuffle: shuffleEnabled, repeat: repeatMode,
        equalizer: eqControls.map(control => Number(control.input.value)),
        audioOutputDeviceId: selectedAudioOutputId,
        winampMode: winampModeEnabled,
        balance: Number(balance.value),
        showRemaining,
        winampPanels: { ...panels }
    };
    try { localStorage.setItem('veggixamp-state', JSON.stringify(state)); }
    catch (error) { console.error('Cannot save player state:', error); }
}
function renderPlaylistSelector() {
    playlistSelect.innerHTML = '';
    playlists.forEach(item => {
        const option = document.createElement('option');
        option.value = item.id;
        option.textContent = item.name;
        playlistSelect.appendChild(option);
    });
    playlistSelect.value = activePlaylistId;
    $('playlist-delete').disabled = playlists.length <= 1;
}
function renderPlaylist() {
    playlistItems.innerHTML = '';
    playlistCount.textContent = `${playlist.length} TRACK${playlist.length === 1 ? '' : 'S'}`;
    if (!playlist.length) {
        const empty = document.createElement('div');
        empty.className = 'empty-playlist';
        empty.textContent = 'PLAYLIST IS EMPTY';
        playlistItems.appendChild(empty);
    } else {
        const fragment = document.createDocumentFragment();
        playlist.forEach((track, index) => {
            const item = document.createElement('div');
            item.className = 'playlist-track';
            item.classList.toggle('active-track', index === currentIndex);
            item.classList.toggle('missing-track', missingPaths.has(track.path));
            item.classList.toggle('selected-track', track === selectedTrack);
            const name = document.createElement('span');
            name.className = 'track-name';
            name.textContent = `${String(index + 1).padStart(2, '0')}. ${track.name}`;
            name.title = track.name;
            const remove = document.createElement('button');
            remove.className = 'remove-track';
            remove.textContent = 'X';
            remove.title = 'Remove track';
            item.append(name, remove);
            fragment.appendChild(item);
        });
        playlistItems.appendChild(fragment);
    }
    updateInfo();
    updateWindowTrackTitle();
    scrollToActiveTrack();
}
function rowIndex(event) {
    const row = event.target.closest('.playlist-track');
    return row ? [...playlistItems.children].indexOf(row) : -1;
}
playlistItems.addEventListener('dblclick', event => {
    if (event.target.closest('.remove-track')) return;
    const index = rowIndex(event);
    if (index !== -1) playTrack(index);
});
playlistItems.addEventListener('click', event => {
    const index = rowIndex(event);
    if (event.target.closest('.remove-track')) removeTrack(index);
    else if (index !== -1) selectTrack(index);
});
function selectTrack(index) {
    playlistItems.querySelector('.selected-track')?.classList.remove('selected-track');
    selectedTrack = playlist[index] || null;
    if (selectedTrack) playlistItems.children[index].classList.add('selected-track');
}
function removeSelectedTrack() {
    const index = playlist.indexOf(selectedTrack);
    if (index === -1) { showMessage('SELECT A TRACK FIRST'); return; }
    selectedTrack = playlist[index + 1] || playlist[index - 1] || null;
    removeTrack(index);
    playlistItems.querySelector('.selected-track')?.scrollIntoView({ block: 'nearest' });
}
$('wa-add').addEventListener('click', () => openButton.click());
$('wa-remove').addEventListener('click', removeSelectedTrack);
function scrollToActiveTrack() {
    playlistItems.querySelector('.active-track')
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
// Promena pesme menja samo oznake, bez ponovnog iscrtavanja cele liste.
function updateActiveTrack() {
    playlistItems.querySelector('.active-track')?.classList.remove('active-track');
    if (currentIndex >= 0) playlistItems.children[currentIndex]?.classList.add('active-track');
    updateInfo();
    updateWindowTrackTitle();
    scrollToActiveTrack();
}
function updateMissingTracks() {
    playlist.forEach((track, index) => {
        playlistItems.children[index]?.classList.toggle('missing-track', missingPaths.has(track.path));
    });
}
async function checkMissingFiles(tracks) {
    const missing = await window.veggixamp.findMissingFiles(tracks.map(track => track.path));
    tracks.forEach(track => missingPaths.delete(track.path));
    missing.forEach(path => missingPaths.add(path));
    updateMissingTracks();
}
function updateTime() {
    trackTime.textContent = `${formatTime(audio.currentTime)} / ${formatTime(audio.duration)}`;
    seek.value = Number.isFinite(audio.duration) && audio.duration > 0
        ? (audio.currentTime / audio.duration) * 1000 : 0;
    $('info-duration').textContent = formatTime(audio.duration);
}
// Stišava ulaz tačno onoliko koliko ekvilajzer najviše pojačava, da ne dođe do izobličenja.
const probeFrequencies = Float32Array.from({ length: 200 }, (_, i) => 20 * Math.pow(1000, i / 199));
function updatePreGain() {
    if (!preGain) return;
    const total = new Float32Array(probeFrequencies.length).fill(1);
    const magnitude = new Float32Array(probeFrequencies.length);
    const phase = new Float32Array(probeFrequencies.length);
    probeFilters.forEach((filter, index) => {
        filter.gain.value = Number(eqControls[index].input.value);
        filter.getFrequencyResponse(probeFrequencies, magnitude, phase);
        magnitude.forEach((value, i) => { if (Number.isFinite(value)) total[i] *= value; });
    });
    preGain.gain.setTargetAtTime(1 / Math.max(1, ...total), audioContext.currentTime, 0.015);
}
function updateEqualizer() {
    eqControls.forEach((control, index) => {
        const value = Number(control.input.value);
        if (equalizerFilters[index]) equalizerFilters[index].gain.setTargetAtTime(value, audioContext.currentTime, 0.015);
        control.label.textContent = value > 0 ? `+${value}` : String(value);
    });
    updatePreGain();
    saveStateSoon();
}
function applyMasterVolume() {
    const value = Math.max(0, Math.min(100, Number(masterEq.value)));
    masterEq.value = value;
    volume.value = value;
    audio.volume = 1;
    if (masterGain && audioContext) {
        masterGain.gain.setTargetAtTime(value / 100, audioContext.currentTime, 0.015);
    }
    $('volume-label').textContent = `VOL ${value}%`;
    $('eq-value-master').textContent = `${value}%`;
    saveStateSoon();
}
masterEq.addEventListener('input', applyMasterVolume);
volume.addEventListener('input', () => {
    masterEq.value = volume.value;
    applyMasterVolume();
});
volume.addEventListener('wheel', event => {
    event.preventDefault();
    masterEq.value = Math.max(0, Math.min(100, Number(masterEq.value) + (event.deltaY < 0 ? 2 : -2)));
    applyMasterVolume();
}, { passive: false });
eqControls.forEach(control => control.input.addEventListener('input', updateEqualizer));
resetEqButton.addEventListener('click', () => {
    eqControls.forEach(control => control.input.value = 0);
    updateEqualizer();
    showMessage('EQUALIZER RESET');
});
// Balans postoji samo u Winamp Mode-u, pa je u Normal Mode-u zvuk uvek u sredini.
function applyBalance() {
    if (!balanceLeft) return;
    const value = winampModeEnabled ? Number(balance.value) / 100 : 0;
    balanceLeft.gain.setTargetAtTime(1 - Math.max(0, value), audioContext.currentTime, 0.015);
    balanceRight.gain.setTargetAtTime(1 + Math.min(0, value), audioContext.currentTime, 0.015);
}
balance.addEventListener('input', () => {
    if (Math.abs(balance.value) < 8) balance.value = 0;
    const value = Number(balance.value);
    applyBalance();
    showMessage(value ? `BALANCE: ${Math.abs(value)}% ${value < 0 ? 'LEFT' : 'RIGHT'}` : 'BALANCE: CENTER', 1200);
    saveStateSoon();
});
balance.addEventListener('dblclick', () => {
    balance.value = 0;
    balance.dispatchEvent(new Event('input'));
});
function updateModeButtons() {
    shuffleButton.textContent = `SHUFFLE: ${shuffleEnabled ? 'ON' : 'OFF'}`;
    shuffleButton.classList.toggle('active', shuffleEnabled);
    const labels = { off: 'OFF', all: 'ALL', one: 'ONE' };
    repeatButton.textContent = `REPEAT: ${labels[repeatMode]}`;
    repeatButton.classList.toggle('active', repeatMode !== 'off');
}
shuffleButton.addEventListener('click', () => {
    shuffleEnabled = !shuffleEnabled; updateModeButtons(); saveState();
    shuffleOrder.reset(playlist, playlist[currentIndex]);
    showMessage(shuffleEnabled ? 'SHUFFLE ENABLED' : 'SHUFFLE DISABLED');
});
repeatButton.addEventListener('click', () => {
    repeatMode = repeatMode === 'off' ? 'all' : repeatMode === 'all' ? 'one' : 'off';
    updateModeButtons(); saveState(); showMessage(`REPEAT ${repeatMode.toUpperCase()}`);
});
// Vraća 'ok', 'failed' ili 'cancelled' (ako je u međuvremenu zatražena druga pesma).
async function loadTrack(index, remember = true) {
    if (index < 0 || index >= playlist.length) return 'failed';
    const loadId = ++currentLoadId;
    const track = playlist[index];
    pendingIndex = index;

    let file = null;
    try { file = await window.veggixamp.getAudioFile(track.path); }
    catch (error) { console.error(error); }

    const position = playlist.indexOf(track);
    if (loadId !== currentLoadId || position === -1) return 'cancelled';
    pendingIndex = null;

    if (!file) {
        missingPaths.add(track.path);
        updateMissingTracks();
        showMessage('FILE NOT FOUND', 4000);
        return 'failed';
    }
    if (missingPaths.delete(track.path)) updateMissingTracks();

    const previous = playlist[currentIndex];
    if (remember && previous && previous !== track) shuffleOrder.remember(previous);
    shuffleOrder.markPlayed(track);
    currentFileSize = file.size;
    currentIndex = position;
    playbackConfirmed = false;
    setPlayback('STOPPED');
    audio.pause(); audio.src = file.url; audio.load();
    trackTitle.textContent = track.name;
    trackTitle.title = track.name;
    trackTime.textContent = '00:00 / 00:00'; seek.value = 0;
    updateActiveTrack(); saveState();
    return 'ok';
}
async function startPlayback() {
    const loadId = currentLoadId;
    await resumeAudioContext();
    if (loadId !== currentLoadId) return 'cancelled';
    try {
        await audio.play();
        return 'ok';
    } catch (error) {
        // STOP, PAUSE ili nova pesma prekidaju play(); to nije greška.
        if (error.name === 'AbortError' || loadId !== currentLoadId) return 'cancelled';
        console.error(error);
        setPlayback('STOPPED');
        showMessage('CANNOT PLAY THIS FILE', 4000);
        return 'failed';
    }
}
async function playTrack(index, remember = true) {
    const result = await loadTrack(index, remember);
    return result === 'ok' ? startPlayback() : result;
}
async function playOrSkip(index) {
    if (await playTrack(index) === 'failed') await playNext(true, index);
}
function clearLoadedTrack() {
    ++currentLoadId;
    pendingIndex = null;
    playbackConfirmed = false;
    setPlayback('STOPPED');
    audio.pause(); audio.removeAttribute('src'); audio.load();
    trackTitle.textContent = 'VEGGIXAMP CLASSIC';
    trackTitle.title = '';
    trackTime.textContent = '00:00 / 00:00'; seek.value = 0;
}
function addTracks(files) {
    if (!files?.length) return;
    const start = playlist.length;
    const added = files.map(file => ({ path: file.path, name: file.name }));
    added.forEach(track => playlist.push(track));
    shuffleOrder.add(added);
    renderPlaylist(); saveState(); showMessage(`${files.length} TRACK(S) ADDED`);
    if (currentIndex === -1) loadTrack(start);
}
function removeTrack(index) {
    if (index < 0 || index >= playlist.length) return;
    const wasCurrent = index === currentIndex;
    const wasPlaying = wasCurrent && !audio.paused;
    if (wasCurrent) { clearLoadedTrack(); currentIndex = -1; }
    const [removed] = playlist.splice(index, 1);
    shuffleOrder.remove(removed);
    pendingIndex = null;
    if (index < currentIndex) currentIndex--;
    renderPlaylist(); saveState();
    if (!playlist.length) { currentIndex = -1; showMessage('PLAYLIST EMPTY'); }
    else if (wasCurrent) {
        const next = Math.min(index, playlist.length - 1);
        if (wasPlaying) playOrSkip(next); else loadTrack(next);
    }
}
openButton.addEventListener('click', async () => {
    try { addTracks(await window.veggixamp.openAudioFiles()); }
    catch (error) { showMessage('OPEN ERROR'); console.error(error); }
});
playButton.addEventListener('click', async () => {
    if (!playlist.length) { openButton.click(); return; }
    const index = Math.max(0, currentIndex);
    if (currentIndex === -1 || !audio.src) await playOrSkip(index);
    else if (await startPlayback() === 'failed') await playNext(true, index);
});
pauseButton.addEventListener('click', () => {
    if (playbackState === 'PLAYING') audio.pause();
    else if (playbackState === 'PAUSED') startPlayback();
});
stopButton.addEventListener('click', () => {
    ++currentLoadId; pendingIndex = null;
    if (!audio.src) return;
    setPlayback('STOPPED');
    audio.pause(); audio.currentTime = 0; seek.value = 0;
});
function getNextIndex(from) {
    if (!playlist.length) return -1;
    if (shuffleEnabled && playlist.length > 1) {
        let track = shuffleOrder.next();
        if (!track && repeatMode === 'all') {
            shuffleOrder.refill(playlist, playlist[from]);
            track = shuffleOrder.next();
        }
        return track ? playlist.indexOf(track) : -1;
    }
    if (from < playlist.length - 1) return from + 1;
    return repeatMode === 'all' ? 0 : -1;
}
function getPreviousIndex(from) {
    if (shuffleEnabled) {
        const track = shuffleOrder.previous(playlist[from]);
        return track ? playlist.indexOf(track) : -1;
    }
    if (from > 0) return from - 1;
    return repeatMode === 'all' ? playlist.length - 1 : -1;
}
// Pušta sledeću dostupnu pesmu i preskače one koje ne mogu da se otvore.
async function playNext(automatic = false, from = pendingIndex ?? currentIndex) {
    for (let attempt = 0; attempt < playlist.length; attempt++) {
        const next = getNextIndex(from);
        if (next === -1) break;
        if (await playTrack(next) !== 'failed') return;
        from = next;
    }
    if (shuffleEnabled) shuffleOrder.refill(playlist, playlist[currentIndex]);
    if (automatic) { setPlayback('STOPPED'); seek.value = 0; }
    showMessage(automatic ? 'PLAYLIST FINISHED' : 'END OF PLAYLIST');
}
async function playPrevious() {
    let from = pendingIndex ?? currentIndex;
    if (from === -1) return;
    for (let attempt = 0; attempt < playlist.length; attempt++) {
        const previous = getPreviousIndex(from);
        if (previous === -1) break;
        if (await playTrack(previous, false) !== 'failed') return;
        from = previous;
    }
    if (audio.src) audio.currentTime = 0;
}
nextButton.addEventListener('click', () => playNext());
previousButton.addEventListener('click', playPrevious);
audio.addEventListener('ended', () => {
    if (repeatMode === 'one') { audio.currentTime = 0; startPlayback(); return; }
    playNext(true);
});
audio.addEventListener('error', () => {
    // Greška usred pesme (npr. isključen disk). Greške pri pokretanju obrađuje startPlayback().
    if (!playbackConfirmed || !audio.error) return;
    playbackConfirmed = false;
    playNext(true);
});
seek.addEventListener('input', () => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) audio.currentTime = seek.value / 1000 * audio.duration;
});
audio.addEventListener('timeupdate', updateTime);
audio.addEventListener('loadedmetadata', () => { updateTime(); updateWinampInfo(); });
audio.addEventListener('playing', () => {
    if (audio.paused) return;
    playbackConfirmed = true;
    setPlayback('PLAYING');
});
audio.addEventListener('pause', () => {
    if (playbackState === 'PLAYING' && audio.paused && !audio.ended) setPlayback('PAUSED');
});

// Klik mišem ne ostavlja fokus na dugmetu, pa razmaknica ne ponavlja poslednji klik.
document.addEventListener('mousedown', event => {
    if (event.target.closest('button')) event.preventDefault();
});
document.addEventListener('pointerup', event => {
    if (event.target.matches?.('input[type="range"]')) event.target.blur();
});
document.addEventListener('change', event => {
    if (event.target.matches('select')) event.target.blur();
});
function seekBy(seconds) {
    if (!Number.isFinite(audio.duration)) return;
    audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + seconds));
}
function changeVolume(step) {
    masterEq.value = Number(masterEq.value) + step;
    applyMasterVolume();
}
// Gleda se položaj tastera, pa donji red Z X C V B radi i na srpskoj tastaturi
// (gde su Y i Z zamenjeni) i na ćirilici.
const shortcuts = {
    KeyZ: () => previousButton.click(),
    KeyX: () => playButton.click(),
    KeyC: () => pauseButton.click(),
    KeyV: () => stopButton.click(),
    KeyB: () => nextButton.click(),
    KeyL: () => openButton.click(),
    KeyS: () => shuffleButton.click(),
    KeyR: () => repeatButton.click(),
    Space: () => (playbackState === 'PLAYING' ? pauseButton : playButton).click(),
    Delete: removeSelectedTrack,
    Enter: () => { if (selectedTrack) playTrack(playlist.indexOf(selectedTrack)); }
};
const repeatingShortcuts = {
    ArrowLeft: () => seekBy(-5),
    ArrowRight: () => seekBy(5),
    ArrowUp: () => changeVolume(2),
    ArrowDown: () => changeVolume(-2)
};
document.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if ($('playlist-modal').classList.contains('visible')) return;
    if (event.target.closest('select, input[type="text"]')) return;
    if (event.target.closest('button') && ['Space', 'Enter'].includes(event.code)) return;
    if (event.target.closest('input[type="range"]') && event.code.startsWith('Arrow')) return;
    const action = repeatingShortcuts[event.code] || (!event.repeat && shortcuts[event.code]);
    if (!action) return;
    event.preventDefault();
    action();
});

function openPlaylistModal(mode) {
    modalMode = mode;
    const titles = { new: 'NEW PLAYLIST', rename: 'RENAME PLAYLIST', delete: 'DELETE PLAYLIST' };
    const deleting = mode === 'delete';
    $('playlist-dialog-title').textContent = titles[mode];
    $('playlist-dialog-text').hidden = !deleting;
    $('playlist-dialog-text').textContent =
        `Delete "${activePlaylist().name}" (${playlist.length} tracks)? Audio files stay on disk.`;
    $('playlist-name-input').hidden = deleting;
    $('playlist-save').textContent = deleting ? 'DELETE' : 'SAVE';
    $('playlist-name-input').value = mode === 'rename' ? activePlaylist().name : `Playlist ${playlists.length + 1}`;
    $('playlist-modal').classList.add('visible');
    $('playlist-modal').setAttribute('aria-hidden', 'false');
    if (deleting) { $('playlist-cancel').focus(); return; }
    $('playlist-name-input').focus();
    $('playlist-name-input').select();
}
function closePlaylistModal() {
    $('playlist-modal').classList.remove('visible');
    $('playlist-modal').setAttribute('aria-hidden', 'true');
    document.activeElement?.blur();
}
$('playlist-new').addEventListener('click', () => openPlaylistModal('new'));
$('playlist-rename').addEventListener('click', () => openPlaylistModal('rename'));
$('playlist-cancel').addEventListener('click', closePlaylistModal);
$('playlist-save').addEventListener('click', () => {
    if (modalMode === 'delete') { closePlaylistModal(); deleteActivePlaylist(); return; }
    const name = $('playlist-name-input').value.trim();
    if (!name) { $('playlist-name-input').focus(); return; }
    if (modalMode === 'new') {
        const item = { id: makeId(), name, tracks: [], currentIndex: -1 };
        playlists.push(item);
        activePlaylistId = item.id;
        switchActivePlaylist();
    } else {
        activePlaylist().name = name;
        renderPlaylistSelector(); renderPlaylist(); saveState();
    }
    closePlaylistModal();
});
$('playlist-name-input').addEventListener('keydown', event => {
    if (event.key === 'Enter') $('playlist-save').click();
});
$('playlist-modal').addEventListener('keydown', event => {
    if (event.key === 'Escape') closePlaylistModal();
});
$('playlist-delete').addEventListener('click', () => {
    if (playlists.length > 1) openPlaylistModal('delete');
});
function deleteActivePlaylist() {
    const index = playlists.findIndex(item => item.id === activePlaylistId);
    playlists.splice(index, 1);
    activePlaylistId = playlists[Math.max(0, index - 1)].id;
    switchActivePlaylist();
}
playlistSelect.addEventListener('change', () => {
    if (playlistSelect.value === activePlaylistId) return;
    activePlaylistId = playlistSelect.value;
    switchActivePlaylist();
});
async function switchActivePlaylist() {
    clearLoadedTrack();
    const active = activePlaylist();
    playlist = active.tracks || [];
    currentIndex = Number.isInteger(active.currentIndex) ? active.currentIndex : -1;
    if (currentIndex < 0 || currentIndex >= playlist.length) currentIndex = playlist.length ? 0 : -1;
    shuffleOrder.reset(playlist, playlist[currentIndex]);
    renderPlaylistSelector(); renderPlaylist(); saveState();
    checkMissingFiles(playlist).catch(console.error);
    if (!playlist.length) showMessage('PLAYLIST EMPTY');
    else if (await loadTrack(currentIndex) === 'ok') showMessage('PLAYLIST LOADED');
}
const barHeights = visualizerBars.map(() => 2);
function animateVisualizer(now = 0) {
    requestAnimationFrame(animateVisualizer);
    if (winampModeEnabled) drawWinampClock(now);
    if (!analyser || !frequencyData) return;
    analyser.getByteFrequencyData(frequencyData);
    if (winampModeEnabled) {
        winampVisualizer.draw(frequencyData, winampRanges, now);
        return;
    }
    visualizerRanges.forEach(([start, end], index) => {
        let peak = 0;
        for (let i = start; i < end; i++) peak = Math.max(peak, frequencyData[i]);
        const height = Math.round(2 + peak / 255 * 27);
        if (height === barHeights[index]) return;
        barHeights[index] = height;
        visualizerBars[index].style.height = `${height}px`;
    });
}
$('minimize').addEventListener('click', () => window.veggixamp.minimize());
$('close').addEventListener('click', () => window.veggixamp.close());

async function setWinampMode(enabled, persist = true) {
    winampModeEnabled = enabled === true;

    document.querySelector('.player')
        .classList.toggle('winamp-mode', winampModeEnabled);

    winampModeButton.textContent =
        `WINAMP MODE: ${winampModeEnabled ? 'ON' : 'OFF'}`;

    winampModeButton.setAttribute(
        'aria-pressed',
        String(winampModeEnabled)
    );

    // Izbor izlaza je isti element; u Winamp Mode-u stoji ispod playliste.
    const output = document.querySelector('.audio-output-control');
    (winampModeEnabled ? $('wa-footer') : document.querySelector('.info-heading')).append(output);
    applyBalance();
    marqueeText = '';
    updateWinampInfo();

    await updateWindowLayout();

    if (persist) saveState();
}
async function updateWindowLayout() {
    const player = document.querySelector('.player');
    player.classList.toggle('hide-equalizer', !panels.equalizer);
    player.classList.toggle('hide-playlist', !panels.playlist);
    $('toggle-eq').classList.toggle('active', panels.equalizer);
    $('toggle-playlist').classList.toggle('active', panels.playlist);

    try {
        await window.veggixamp.setWindowMode(winampModeEnabled, { ...panels });
    } catch (error) {
        console.error('Cannot change window mode:', error);
    }
}
function togglePanel(name) {
    panels[name] = !panels[name];
    updateWindowLayout();
    saveState();
}
$('toggle-eq').addEventListener('click', () => togglePanel('equalizer'));
$('toggle-playlist').addEventListener('click', () => togglePanel('playlist'));

winampModeButton.addEventListener('click', () => {
    setWinampMode(!winampModeEnabled);
});

async function restoreState() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem('veggixamp-state')); } catch (error) { console.error(error); }
    if (saved && Array.isArray(saved.playlists) && saved.playlists.length) {
        playlists = saved.playlists
            .filter(item => item && typeof item.name === 'string' && Array.isArray(item.tracks))
            .map(item => ({
                id: typeof item.id === 'string' ? item.id : makeId(),
                name: item.name,
                tracks: item.tracks.filter(track => track && typeof track.path === 'string' && typeof track.name === 'string'),
                currentIndex: Number.isInteger(item.currentIndex) ? item.currentIndex : -1
            }));
    } else if (saved && Array.isArray(saved.playlist)) {
        playlists = [{ id: makeId(), name: 'Default', tracks: saved.playlist, currentIndex: saved.currentIndex ?? 0 }];
    }
    if (!playlists.length) playlists = [{ id: makeId(), name: 'Default', tracks: [], currentIndex: -1 }];
    activePlaylistId = playlists.some(item => item.id === saved?.activePlaylistId)
        ? saved.activePlaylistId : playlists[0].id;
    const active = activePlaylist();
    playlist = active.tracks;
    currentIndex = active.currentIndex >= 0 && active.currentIndex < playlist.length ? active.currentIndex : (playlist.length ? 0 : -1);
    shuffleOrder.reset(playlist, playlist[currentIndex]);
    shuffleEnabled = saved?.shuffle === true;
    if (['off', 'all', 'one'].includes(saved?.repeat)) repeatMode = saved.repeat;
    const vol = Number(saved?.volume);
    if (Number.isFinite(vol)) masterEq.value = Math.max(0, Math.min(100, vol));
    if (Array.isArray(saved?.equalizer)) {
        const previousBands = saved.equalizer.length === 5
            ? saved.equalizer.slice(1) : saved.equalizer;
        eqControls.forEach((control, i) => {
            const value = Number(previousBands[i]);
            if (Number.isFinite(value)) control.input.value = Math.max(-12, Math.min(12, value));
        });
    }
    const savedBalance = Number(saved?.balance);
    if (Number.isFinite(savedBalance)) balance.value = savedBalance;
    showRemaining = saved?.showRemaining === true;
    panels.equalizer = saved?.winampPanels?.equalizer !== false;
    panels.playlist = saved?.winampPanels?.playlist !== false;
    await setWinampMode(saved?.winampMode === true, false);
    await loadAudioOutputDevices(saved?.audioOutputDeviceId || 'default');
    updateModeButtons(); updateEqualizer(); applyMasterVolume();
    renderPlaylistSelector(); renderPlaylist();
    checkMissingFiles(playlist).catch(console.error);
    if (currentIndex >= 0 && await loadTrack(currentIndex) === 'ok') showMessage('PLAYLIST RESTORED');
    saveState();
}
initializeAudioSystem();
restoreState().catch(error => { console.error('State restoration error:', error); showMessage('RESTORE ERROR', 10000); });
animateVisualizer();
window.veggixamp.getVersion().then(version => { $('app-version').textContent = `VEGGIXAMP v${version}`; });

