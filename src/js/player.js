const audio = document.getElementById('audio');

const playButton = document.getElementById('play');
const pauseButton = document.getElementById('pause');
const stopButton = document.getElementById('stop');
const openButton = document.getElementById('open');
const previousButton = document.getElementById('previous');
const nextButton = document.getElementById('next');

const seek = document.getElementById('seek');
const volume = document.getElementById('volume');

const trackTitle = document.getElementById('track-title');
const trackTime = document.getElementById('track-time');
const status = document.querySelector('.status');

const playlistItems = document.getElementById('playlist-items');
const playlistCount = document.getElementById('playlist-count');

const shuffleButton = document.getElementById('shuffle');
const repeatButton = document.getElementById('repeat');
const resetEqButton = document.getElementById('eq-reset');

const eqFrequencies = [60, 250, 1000, 4000, 12000];

const eqControls = eqFrequencies.map(frequency => ({
    frequency,
    input: document.getElementById(`eq-${frequency}`),
    label: document.getElementById(`eq-value-${frequency}`)
}));

let playlist = [];
let currentIndex = -1;
let shuffleEnabled = false;
let repeatMode = 'off';
let currentLoadId = 0;

let audioContext = null;
let sourceNode = null;
let analyser = null;
let equalizerFilters = [];
let frequencyData = null;

// ======================================
// AUDIO SISTEM I EKVILAJZER
// ======================================

function initializeAudioSystem() {
    try {
        const AudioContextClass =
            window.AudioContext || window.webkitAudioContext;

        if (!AudioContextClass) {
            throw new Error('Web Audio API is not supported');
        }

        audioContext = new AudioContextClass();

        sourceNode = audioContext.createMediaElementSource(audio);

        const filterSettings = [
            { type: 'lowshelf', frequency: 60 },
            { type: 'peaking', frequency: 250, Q: 1 },
            { type: 'peaking', frequency: 1000, Q: 1 },
            { type: 'peaking', frequency: 4000, Q: 1 },
            { type: 'highshelf', frequency: 12000 }
        ];

        equalizerFilters = filterSettings.map(settings => {
            const filter = audioContext.createBiquadFilter();

            filter.type = settings.type;
            filter.frequency.value = settings.frequency;

            if (settings.Q) {
                filter.Q.value = settings.Q;
            }

            filter.gain.value = 0;

            return filter;
        });

        analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.8;

        sourceNode.connect(equalizerFilters[0]);

        for (let i = 0; i < equalizerFilters.length - 1; i++) {
            equalizerFilters[i].connect(equalizerFilters[i + 1]);
        }

        equalizerFilters[equalizerFilters.length - 1].connect(analyser);
        analyser.connect(audioContext.destination);

        frequencyData = new Uint8Array(analyser.frequencyBinCount);

        console.log('Audio system initialized!');
    } catch (error) {
        console.error('Audio system initialization error:', error);
        status.textContent = 'AUDIO SYSTEM ERROR';
    }
}

async function resumeAudioContext() {
    if (audioContext && audioContext.state === 'suspended') {
        try {
            await audioContext.resume();
        } catch (error) {
            console.error('Audio context resume error:', error);
        }
    }
}

// ======================================
// ČUVANJE PODEŠAVANJA
// ======================================

function saveState() {
    const state = {
        playlist,
        currentIndex,
        volume: Number(volume.value),
        shuffle: shuffleEnabled,
        repeat: repeatMode,
        equalizer: eqControls.map(control =>
            Number(control.input.value)
        )
    };

    try {
        localStorage.setItem(
            'veggixamp-state',
            JSON.stringify(state)
        );
    } catch (error) {
        console.error('Cannot save player state:', error);
    }
}

// ======================================
// FORMATIRANJE VREMENA
// ======================================

function formatTime(seconds) {
    if (!Number.isFinite(seconds)) return '00:00';

    const min = Math.floor(seconds / 60);
    const sec = Math.floor(seconds % 60);

    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function updateTime() {
    const elapsed = formatTime(audio.currentTime);
    const total = formatTime(audio.duration);

    trackTime.textContent = `${elapsed} / ${total}`;

    if (Number.isFinite(audio.duration) && audio.duration > 0) {
        seek.value = (audio.currentTime / audio.duration) * 100;
    } else {
        seek.value = 0;
    }
}

// ======================================
// EKVILAJZER
// ======================================

function updateEqualizer() {
    eqControls.forEach((control, index) => {
        const value = Number(control.input.value);

        if (equalizerFilters[index]) {
            equalizerFilters[index].gain.value = value;
        }

        control.label.textContent =
            value > 0 ? `+${value}` : `${value}`;
    });

    saveState();
}

eqControls.forEach(control => {
    control.input.addEventListener('input', updateEqualizer);
});

resetEqButton.addEventListener('click', () => {
    eqControls.forEach(control => {
        control.input.value = 0;
    });

    updateEqualizer();

    status.textContent = 'EQUALIZER RESET';
});

// ======================================
// SHUFFLE I REPEAT
// ======================================

function updateModeButtons() {
    shuffleButton.textContent =
        `SHUFFLE: ${shuffleEnabled ? 'ON' : 'OFF'}`;

    shuffleButton.classList.toggle('active', shuffleEnabled);

    const labels = {
        off: 'OFF',
        all: 'ALL',
        one: 'ONE'
    };

    repeatButton.textContent =
        `REPEAT: ${labels[repeatMode]}`;

    repeatButton.classList.toggle('active', repeatMode !== 'off');
}

shuffleButton.addEventListener('click', () => {
    shuffleEnabled = !shuffleEnabled;

    updateModeButtons();
    saveState();

    status.textContent = shuffleEnabled
        ? 'SHUFFLE ENABLED'
        : 'SHUFFLE DISABLED';
});

repeatButton.addEventListener('click', () => {
    if (repeatMode === 'off') {
        repeatMode = 'all';
    } else if (repeatMode === 'all') {
        repeatMode = 'one';
    } else {
        repeatMode = 'off';
    }

    updateModeButtons();
    saveState();

    status.textContent = `REPEAT ${repeatMode.toUpperCase()}`;
});

// ======================================
// PLAYLISTA
// ======================================

function renderPlaylist() {
    playlistItems.innerHTML = '';

    playlistCount.textContent =
        `${playlist.length} TRACK${playlist.length === 1 ? '' : 'S'}`;

    if (playlist.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-playlist';
        empty.textContent = 'PLAYLIST IS EMPTY';
        playlistItems.appendChild(empty);
        return;
    }

    playlist.forEach((track, index) => {
        const item = document.createElement('div');
        item.className = 'playlist-track';

        if (index === currentIndex) {
            item.classList.add('active-track');
        }

        const name = document.createElement('span');
        name.className = 'track-name';
        name.textContent =
            `${String(index + 1).padStart(2, '0')}. ${track.name}`;

        name.title = track.name;

        name.addEventListener('dblclick', () => {
            playTrack(index);
        });

        const removeButton = document.createElement('button');
        removeButton.className = 'remove-track';
        removeButton.textContent = 'X';
        removeButton.title = 'Remove track';

        removeButton.addEventListener('click', event => {
            event.stopPropagation();
            removeTrack(index);
        });

        item.appendChild(name);
        item.appendChild(removeButton);

        playlistItems.appendChild(item);
    });
}

// ======================================
// UČITAVANJE I REPRODUKCIJA PESAMA
// ======================================

async function loadTrack(index) {
    if (index < 0 || index >= playlist.length) {
        return false;
    }

    const loadId = ++currentLoadId;
    const track = playlist[index];

    try {
        const audioUrl =
            await window.veggixamp.getAudioUrl(track.path);

        if (loadId !== currentLoadId) {
            return false;
        }

        currentIndex = index;

        audio.pause();
        audio.src = audioUrl;
        audio.load();

        trackTitle.textContent = track.name.substring(0, 32);
        trackTime.textContent = '00:00';
        seek.value = 0;

        status.textContent = 'TRACK LOADED';

        renderPlaylist();
        saveState();

        return true;
    } catch (error) {
        if (loadId === currentLoadId) {
            status.textContent = 'FILE NOT FOUND';
            console.error(error);
        }

        return false;
    }
}

async function playTrack(index) {
    const loaded = await loadTrack(index);

    if (!loaded) return;

    await resumeAudioContext();

    try {
        await audio.play();
        status.textContent = 'PLAYING';
    } catch (error) {
        status.textContent = 'PLAYBACK ERROR';
        console.error(error);
    }
}

// ======================================
// DODAVANJE I UKLANJANJE PESAMA
// ======================================

function addTracks(files) {
    if (!files || files.length === 0) return;

    const firstNewTrack = playlist.length;

    files.forEach(file => {
        playlist.push({
            path: file.path,
            name: file.name
        });
    });

    renderPlaylist();
    saveState();

    status.textContent = `${files.length} TRACK(S) ADDED`;

    if (currentIndex === -1) {
        loadTrack(firstNewTrack);
    }
}

function removeTrack(index) {
    if (index < 0 || index >= playlist.length) return;

    const removingCurrent = index === currentIndex;

    if (removingCurrent) {
        ++currentLoadId;

        audio.pause();
        audio.removeAttribute('src');
        audio.load();

        currentIndex = -1;

        trackTitle.textContent = 'VEGGIXAMP CLASSIC';
        trackTime.textContent = '00:00';
        seek.value = 0;
    }

    playlist.splice(index, 1);

    if (index < currentIndex) {
        currentIndex--;
    }

    if (playlist.length === 0) {
        currentIndex = -1;
        status.textContent = 'PLAYLIST EMPTY';
    } else if (removingCurrent) {
        loadTrack(Math.min(index, playlist.length - 1));
    }

    renderPlaylist();
    saveState();
}

// ======================================
// OPEN
// ======================================

openButton.addEventListener('click', async () => {
    try {
        const files = await window.veggixamp.openAudioFiles();
        addTracks(files);
    } catch (error) {
        status.textContent = 'OPEN ERROR';
        console.error(error);
    }
});

// ======================================
// PLAY / PAUSE / STOP
// ======================================

playButton.addEventListener('click', async () => {
    if (playlist.length === 0) {
        openButton.click();
        return;
    }

    if (currentIndex === -1) {
        await playTrack(0);
        return;
    }

    if (!audio.src) {
        await playTrack(currentIndex);
        return;
    }

    await resumeAudioContext();

    try {
        await audio.play();
        status.textContent = 'PLAYING';
    } catch (error) {
        status.textContent = 'PLAYBACK ERROR';
        console.error(error);
    }
});

pauseButton.addEventListener('click', () => {
    audio.pause();
    status.textContent = 'PAUSED';
});

stopButton.addEventListener('click', () => {
    audio.pause();
    audio.currentTime = 0;
    seek.value = 0;
    status.textContent = 'STOPPED';
});

// ======================================
// NEXT / PREVIOUS
// ======================================

function getNextIndex() {
    if (playlist.length === 0) return -1;

    if (shuffleEnabled && playlist.length > 1) {
        let nextIndex;

        do {
            nextIndex = Math.floor(Math.random() * playlist.length);
        } while (nextIndex === currentIndex);

        return nextIndex;
    }

    if (currentIndex < playlist.length - 1) {
        return currentIndex + 1;
    }

    if (repeatMode === 'all') {
        return 0;
    }

    return -1;
}

nextButton.addEventListener('click', () => {
    const nextIndex = getNextIndex();

    if (nextIndex !== -1) {
        playTrack(nextIndex);
    }
});

previousButton.addEventListener('click', () => {
    if (playlist.length === 0 || currentIndex === -1) return;

    if (currentIndex > 0) {
        playTrack(currentIndex - 1);
    } else if (repeatMode === 'all') {
        playTrack(playlist.length - 1);
    } else {
        audio.currentTime = 0;
    }
});

// ======================================
// AUTOMATSKI PRELAZAK NA SLEDEĆU PESMU
// ======================================

audio.addEventListener('ended', () => {
    if (playlist.length === 0) return;

    if (repeatMode === 'one') {
        audio.currentTime = 0;

        audio.play().catch(error => {
            console.error(error);
        });

        return;
    }

    const nextIndex = getNextIndex();

    if (nextIndex !== -1) {
        playTrack(nextIndex);
    } else {
        status.textContent = 'PLAYLIST FINISHED';
        seek.value = 0;
    }
});

// ======================================
// JAČINA ZVUKA
// ======================================

function updateVolume() {
    audio.volume = Number(volume.value) / 100;

    document.getElementById('volume-label').textContent =
        `VOL ${volume.value}%`;

    saveState();
}

volume.addEventListener('input', updateVolume);

volume.addEventListener('wheel', event => {
    event.preventDefault();

    const step = 2;

    if (event.deltaY < 0) {
        volume.value = Math.min(100, Number(volume.value) + step);
    } else {
        volume.value = Math.max(0, Number(volume.value) - step);
    }

    updateVolume();
}, { passive: false });

// ======================================
// POZICIJA PESME
// ======================================

seek.addEventListener('input', () => {
    if (audio.duration) {
        audio.currentTime =
            (seek.value / 100) * audio.duration;
    }
});

audio.addEventListener('timeupdate', updateTime);

audio.addEventListener('loadedmetadata', updateTime);

audio.addEventListener('play', () => {
    status.textContent = 'PLAYING';
});

audio.addEventListener('pause', () => {
    if (audio.currentTime > 0 && !audio.ended) {
        status.textContent = 'PAUSED';
    }
});

// ======================================
// PRAVA AUDIO VIZUELIZACIJA
// ======================================

const bars = document.querySelectorAll('.visualizer span');

function animateVisualizer() {
    requestAnimationFrame(animateVisualizer);

    if (!analyser || !frequencyData) return;

    analyser.getByteFrequencyData(frequencyData);

    const binCount = frequencyData.length;
    const barCount = bars.length;

    bars.forEach((bar, index) => {
        const start = Math.floor(index * binCount / barCount);
        const end = Math.max(
            start + 1,
            Math.floor((index + 1) * binCount / barCount)
        );

        let total = 0;

        for (let i = start; i < end; i++) {
            total += frequencyData[i];
        }

        const average = total / (end - start);
        const height = 2 + (average / 255) * 27;

        bar.style.height = `${height}px`;
    });
}

// ======================================
// KONTROLE PROZORA
// ======================================

document.getElementById('minimize').addEventListener('click', () => {
    window.veggixamp.minimize();
});

document.getElementById('close').addEventListener('click', () => {
    window.veggixamp.close();
});

// ======================================
// VRAĆANJE SAČUVANIH PODATAKA
// ======================================

async function restoreState() {
    let savedState = null;

    try {
        savedState = JSON.parse(
            localStorage.getItem('veggixamp-state')
        );
    } catch (error) {
        console.error('Saved settings could not be read:', error);
    }

    if (!savedState || typeof savedState !== 'object') {
        updateModeButtons();
        updateEqualizer();
        renderPlaylist();
        updateVolume();
        return;
    }

    shuffleEnabled = savedState.shuffle === true;

    if (['off', 'all', 'one'].includes(savedState.repeat)) {
        repeatMode = savedState.repeat;
    }

    const savedVolume = Number(savedState.volume);

    if (Number.isFinite(savedVolume)) {
        volume.value = Math.max(0, Math.min(100, savedVolume));
    }

    if (Array.isArray(savedState.equalizer)) {
        eqControls.forEach((control, index) => {
            const value = Number(savedState.equalizer[index]);

            if (Number.isFinite(value)) {
                control.input.value = Math.max(-12, Math.min(12, value));
            }
        });
    }

    updateModeButtons();
    updateEqualizer();
    updateVolume();

    if (Array.isArray(savedState.playlist)) {
        const restoredTracks = savedState.playlist.filter(track =>
            track &&
            typeof track.path === 'string' &&
            typeof track.name === 'string'
        );

        const checkedTracks = await Promise.all(
            restoredTracks.map(async track => {
                try {
                    await window.veggixamp.getAudioUrl(track.path);
                    return track;
                } catch {
                    return null;
                }
            })
        );

        playlist = checkedTracks.filter(Boolean);
    }

    renderPlaylist();

    if (playlist.length > 0) {
        const savedIndex = Number(savedState.currentIndex);

        currentIndex =
            Number.isInteger(savedIndex) &&
            savedIndex >= 0 &&
            savedIndex < playlist.length
                ? savedIndex
                : 0;

        await loadTrack(currentIndex);

        status.textContent = 'PLAYLIST RESTORED';
    } else {
        currentIndex = -1;
        status.textContent = 'READY TO PLAY';
    }

    saveState();
}

// ======================================
// POKRETANJE APLIKACIJE
// ======================================

initializeAudioSystem();

restoreState().catch(error => {
    console.error("State restoration error:", error);
    status.textContent = "RESTORE ERROR";
});

animateVisualizer();

console.log("Veggixamp Classic initialized!");


