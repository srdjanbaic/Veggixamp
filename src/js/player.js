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
let winampModeEnabled = false;
let sourceNode = null;
let analyser = null;
let masterGain = null;
let equalizerFilters = [];
let frequencyData = null;
let modalMode = 'new';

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
function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
    const min = Math.floor(seconds / 60);
    const sec = Math.floor(seconds % 60);
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
function fileFormat(name) {
    const match = String(name || '').match(/\.([^.]+)$/);
    return match ? match[1].toUpperCase() : 'UNKNOWN';
}
function updateWindowTrackTitle() {
    const track = playlist[currentIndex];

    const title = track
        ? `${String(currentIndex + 1).padStart(2, '0')} – ${track.name}`
        : 'Veggixamp Classic';

    window.veggixamp.setTrackTitle(title);
}

function setStatus(value) {
    status.textContent = value;
    $('info-playback').textContent = value;
    $('info-summary').textContent = value === 'PLAYING'
        ? 'Audio is currently playing.'
        : value === 'PAUSED' ? 'Playback is paused.'
        : value === 'PLAYLIST EMPTY' ? 'Add audio files with OPEN to begin.'
        : value;
}
function updateInfo() {
    const track = playlist[currentIndex];
    $('info-track').textContent = track ? track.name : 'No track selected';
    $('info-format').textContent = track ? fileFormat(track.name) : '---';
    $('info-duration').textContent = formatTime(audio.duration);
    $('info-playlist').textContent = activePlaylist().name;
    $('info-summary').textContent = track
        ? `${playlist.length} track(s) in this playlist`
        : 'Add audio files with OPEN to begin.';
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
        masterGain = audioContext.createGain();
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.8;

        sourceNode.connect(equalizerFilters[0]);
        for (let i = 0; i < equalizerFilters.length - 1; i++) {
            equalizerFilters[i].connect(equalizerFilters[i + 1]);
        }
        equalizerFilters[equalizerFilters.length - 1].connect(masterGain);
        masterGain.connect(analyser);
        analyser.connect(audioContext.destination);
        frequencyData = new Uint8Array(analyser.frequencyBinCount);
        // Saved settings are applied later by restoreState().
    } catch (error) {
        console.error('Audio system initialization error:', error);
        setStatus('AUDIO SYSTEM ERROR');
    }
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
            await audioContext.setSinkId(target.deviceId || 'default');
            selectedAudioOutputId = target.deviceId || 'default';
            audioOutputSelect.value = selectedAudioOutputId;
        } catch (error) {
            console.error('Cannot select audio output:', error);

            if (target !== defaultDevice) {
                await audioContext.setSinkId(defaultDevice.deviceId || 'default');
                selectedAudioOutputId = defaultDevice.deviceId || 'default';
                audioOutputSelect.value = selectedAudioOutputId;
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
    const previousId = selectedAudioOutputId;
    const requestedId = audioOutputSelect.value;

    try {
        await audioContext.setSinkId(requestedId);
        selectedAudioOutputId = requestedId;
        saveState();
        console.log('Audio output changed:', requestedId);
    } catch (error) {
        console.error('Audio output change failed:', error);
        audioOutputSelect.value = previousId;
        setStatus('OUTPUT CHANGE FAILED');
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
function saveState() {
    syncActivePlaylist();
    const state = {
        version: 2, playlists, activePlaylistId,
        volume: Number(volume.value), shuffle: shuffleEnabled, repeat: repeatMode,
        equalizer: eqControls.map(control => Number(control.input.value)),
        audioOutputDeviceId: selectedAudioOutputId,
        winampMode: winampModeEnabled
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
        playlist.forEach((track, index) => {
            const item = document.createElement('div');
            item.className = `playlist-track${index === currentIndex ? ' active-track' : ''}`;
            const name = document.createElement('span');
            name.className = 'track-name';
            name.textContent = `${String(index + 1).padStart(2, '0')}. ${track.name}`;
            name.title = track.name;
            name.addEventListener('dblclick', () => playTrack(index));
            const remove = document.createElement('button');
            remove.className = 'remove-track';
            remove.textContent = 'X';
            remove.title = 'Remove track';
            remove.addEventListener('click', event => {
                event.stopPropagation();
                removeTrack(index);
            });
            item.append(name, remove);
            playlistItems.appendChild(item);
        });
    }
    updateInfo();
    updateWindowTrackTitle();

    const activeItem = playlistItems.querySelector('.active-track');
    if (activeItem) {
        activeItem.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
}
function updateTime() {
    trackTime.textContent = `${formatTime(audio.currentTime)} / ${formatTime(audio.duration)}`;
    seek.value = Number.isFinite(audio.duration) && audio.duration > 0
        ? (audio.currentTime / audio.duration) * 100 : 0;
    $('info-duration').textContent = formatTime(audio.duration);
}
function updateEqualizer() {
    eqControls.forEach((control, index) => {
        const value = Number(control.input.value);
        if (equalizerFilters[index]) equalizerFilters[index].gain.setTargetAtTime(value, audioContext.currentTime, 0.015);
        control.label.textContent = value > 0 ? `+${value}` : String(value);
    });
    saveState();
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
    saveState();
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
    setStatus('EQUALIZER RESET');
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
    setStatus(shuffleEnabled ? 'SHUFFLE ENABLED' : 'SHUFFLE DISABLED');
});
repeatButton.addEventListener('click', () => {
    repeatMode = repeatMode === 'off' ? 'all' : repeatMode === 'all' ? 'one' : 'off';
    updateModeButtons(); saveState(); setStatus(`REPEAT ${repeatMode.toUpperCase()}`);
});
async function loadTrack(index) {
    if (index < 0 || index >= playlist.length) return false;
    const loadId = ++currentLoadId;
    const track = playlist[index];
    try {
        const url = await window.veggixamp.getAudioUrl(track.path);
        if (loadId !== currentLoadId) return false;
        currentIndex = index;
        audio.pause(); audio.src = url; audio.load();
        trackTitle.textContent = track.name.substring(0, 32);
        trackTime.textContent = '00:00 / 00:00'; seek.value = 0;
        setStatus('TRACK LOADED');
        renderPlaylist(); saveState();
        return true;
    } catch (error) {
        if (loadId === currentLoadId) { setStatus('FILE NOT FOUND'); console.error(error); }
        return false;
    }
}
async function playTrack(index) {
    if (!await loadTrack(index)) return;
    await resumeAudioContext();
    try { await audio.play(); setStatus('PLAYING'); }
    catch (error) { setStatus('PLAYBACK ERROR'); console.error(error); }
}
function addTracks(files) {
    if (!files?.length) return;
    const start = playlist.length;
    files.forEach(file => playlist.push({ path: file.path, name: file.name }));
    renderPlaylist(); saveState(); setStatus(`${files.length} TRACK(S) ADDED`);
    if (currentIndex === -1) loadTrack(start);
}
function removeTrack(index) {
    if (index < 0 || index >= playlist.length) return;
    const wasCurrent = index === currentIndex;
    if (wasCurrent) {
        ++currentLoadId; audio.pause(); audio.removeAttribute('src'); audio.load();
        currentIndex = -1; trackTitle.textContent = 'VEGGIXAMP CLASSIC';
        trackTime.textContent = '00:00 / 00:00'; seek.value = 0;
    }
    playlist.splice(index, 1);
    if (index < currentIndex) currentIndex--;
    if (!playlist.length) { currentIndex = -1; setStatus('PLAYLIST EMPTY'); }
    else if (wasCurrent) loadTrack(Math.min(index, playlist.length - 1));
    renderPlaylist(); saveState();
}
openButton.addEventListener('click', async () => {
    try { addTracks(await window.veggixamp.openAudioFiles()); }
    catch (error) { setStatus('OPEN ERROR'); console.error(error); }
});
playButton.addEventListener('click', async () => {
    if (!playlist.length) { openButton.click(); return; }
    if (currentIndex === -1 || !audio.src) { await playTrack(Math.max(0, currentIndex)); return; }
    await resumeAudioContext();
    try { await audio.play(); setStatus('PLAYING'); }
    catch (error) { setStatus('PLAYBACK ERROR'); console.error(error); }
});
pauseButton.addEventListener('click', () => { audio.pause(); setStatus('PAUSED'); });
stopButton.addEventListener('click', () => { audio.pause(); audio.currentTime = 0; seek.value = 0; setStatus('STOPPED'); });
function getNextIndex() {
    if (!playlist.length) return -1;
    if (shuffleEnabled && playlist.length > 1) {
        let next;
        do { next = Math.floor(Math.random() * playlist.length); } while (next === currentIndex);
        return next;
    }
    if (currentIndex < playlist.length - 1) return currentIndex + 1;
    return repeatMode === 'all' ? 0 : -1;
}
nextButton.addEventListener('click', () => { const next = getNextIndex(); if (next !== -1) playTrack(next); });
previousButton.addEventListener('click', () => {
    if (!playlist.length || currentIndex === -1) return;
    if (currentIndex > 0) playTrack(currentIndex - 1);
    else if (repeatMode === 'all') playTrack(playlist.length - 1);
    else audio.currentTime = 0;
});
audio.addEventListener('ended', () => {
    if (repeatMode === 'one') { audio.currentTime = 0; audio.play().catch(console.error); return; }
    const next = getNextIndex();
    if (next !== -1) playTrack(next); else { setStatus('PLAYLIST FINISHED'); seek.value = 0; }
});
seek.addEventListener('input', () => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) audio.currentTime = seek.value / 100 * audio.duration;
});
audio.addEventListener('timeupdate', updateTime);
audio.addEventListener('loadedmetadata', updateTime);
audio.addEventListener('play', () => setStatus('PLAYING'));
audio.addEventListener('pause', () => { if (audio.currentTime > 0 && !audio.ended) setStatus('PAUSED'); });

function openPlaylistModal(mode) {
    modalMode = mode;
    $('playlist-dialog-title').textContent = mode === 'new' ? 'NEW PLAYLIST' : 'RENAME PLAYLIST';
    $('playlist-name-input').value = mode === 'rename' ? activePlaylist().name : `Playlist ${playlists.length + 1}`;
    $('playlist-modal').classList.add('visible');
    $('playlist-modal').setAttribute('aria-hidden', 'false');
    $('playlist-name-input').focus();
    $('playlist-name-input').select();
}
function closePlaylistModal() {
    $('playlist-modal').classList.remove('visible');
    $('playlist-modal').setAttribute('aria-hidden', 'true');
}
$('playlist-new').addEventListener('click', () => openPlaylistModal('new'));
$('playlist-rename').addEventListener('click', () => openPlaylistModal('rename'));
$('playlist-cancel').addEventListener('click', closePlaylistModal);
$('playlist-save').addEventListener('click', () => {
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
    if (event.key === 'Escape') closePlaylistModal();
});
$('playlist-delete').addEventListener('click', () => {
    if (playlists.length <= 1) return;
    const index = playlists.findIndex(item => item.id === activePlaylistId);
    ++currentLoadId; audio.pause(); audio.removeAttribute('src'); audio.load();
    playlists.splice(index, 1);
    activePlaylistId = playlists[Math.max(0, index - 1)].id;
    switchActivePlaylist();
});
playlistSelect.addEventListener('change', () => {
    if (playlistSelect.value === activePlaylistId) return;
    activePlaylistId = playlistSelect.value;
    switchActivePlaylist();
});
async function switchActivePlaylist() {
    ++currentLoadId; audio.pause(); audio.removeAttribute('src'); audio.load();
    const active = activePlaylist();
    playlist = active.tracks || [];
    currentIndex = Number.isInteger(active.currentIndex) ? active.currentIndex : -1;
    if (currentIndex < 0 || currentIndex >= playlist.length) currentIndex = playlist.length ? 0 : -1;
    renderPlaylistSelector(); renderPlaylist();
    trackTitle.textContent = 'VEGGIXAMP CLASSIC';
    trackTime.textContent = '00:00 / 00:00'; seek.value = 0;
    if (currentIndex >= 0) await loadTrack(currentIndex);
    setStatus(playlist.length ? 'PLAYLIST LOADED' : 'PLAYLIST EMPTY');
    saveState();
}
function animateVisualizer() {
    requestAnimationFrame(animateVisualizer);
    if (!analyser || !frequencyData) return;
    analyser.getByteFrequencyData(frequencyData);
    const bars = document.querySelectorAll('.visualizer span');
    bars.forEach((bar, index) => {
        const start = Math.floor(index * frequencyData.length / bars.length);
        const end = Math.max(start + 1, Math.floor((index + 1) * frequencyData.length / bars.length));
        let total = 0;
        for (let i = start; i < end; i++) total += frequencyData[i];
        bar.style.height = `${2 + (total / (end - start) / 255) * 27}px`;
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

    try {
        await window.veggixamp.setWindowMode(winampModeEnabled);
    } catch (error) {
        console.error('Cannot change window mode:', error);
    }

    if (persist) saveState();
}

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
    const valid = await Promise.all(active.tracks.map(async track => {
        try { await window.veggixamp.getAudioUrl(track.path); return track; } catch { return null; }
    }));
    active.tracks = valid.filter(Boolean);
    playlist = active.tracks;
    currentIndex = active.currentIndex >= 0 && active.currentIndex < playlist.length ? active.currentIndex : (playlist.length ? 0 : -1);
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
    await setWinampMode(saved?.winampMode === true, false);
    await loadAudioOutputDevices(saved?.audioOutputDeviceId || 'default');
    updateModeButtons(); updateEqualizer(); applyMasterVolume();
    renderPlaylistSelector(); renderPlaylist();
    if (currentIndex >= 0) { await loadTrack(currentIndex); setStatus('PLAYLIST RESTORED'); }
    else setStatus('READY TO PLAY');
    saveState();
}
initializeAudioSystem();
restoreState().catch(error => { console.error('State restoration error:', error); setStatus('RESTORE ERROR'); });
animateVisualizer();
console.log('Veggixamp Classic 1.1 initialized');
