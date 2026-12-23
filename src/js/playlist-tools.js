// Alati playliste (ADD, REM, SEL, MISC, LIST), prevlačenje fajlova i otvaranje iz Caje.
function replaceOrder(tracks) {
    const current = playlist[currentIndex];
    playlist.length = 0;
    tracks.forEach(track => playlist.push(track));
    currentIndex = playlist.indexOf(current);
    pendingIndex = null;
    renderPlaylist();
    saveState();
}
function sortPlaylist(key) {
    const compare = new Intl.Collator('sr-Latn', { numeric: true, sensitivity: 'base' }).compare;
    replaceOrder([...playlist].sort((a, b) => compare(key(a), key(b))));
    showMessage('PLAYLIST SORTED');
}
function randomizePlaylist() {
    const order = new ShuffleOrder();
    order.refill(playlist);
    replaceOrder(order.queue);
    showMessage('PLAYLIST RANDOMIZED');
}
// Pomera izabrane pesme za jedno mesto (Alt + strelice).
function moveSelected(step) {
    const tracks = [...playlist];
    const order = step < 0 ? tracks.keys() : [...tracks.keys()].reverse();
    for (const index of [...order]) {
        const target = index + step;
        if (!selectedTracks.has(tracks[index])) continue;
        if (target < 0 || target >= tracks.length || selectedTracks.has(tracks[target])) continue;
        [tracks[index], tracks[target]] = [tracks[target], tracks[index]];
    }
    replaceOrder(tracks);
    const first = tracks.find(track => selectedTracks.has(track));
    trackRows.get(first)?.scrollIntoView({ block: 'nearest' });
}
function selectMissing() {
    return playlist.filter(track => missingPaths.has(track.path));
}

async function dropFiles(list) {
    const paths = list.map(file => window.veggixamp.pathForFile(file)).filter(Boolean);
    const skin = paths.find(path => /\.wsz$/i.test(path));
    if (skin) { await importSkin(skin); return; }
    const tracks = await window.veggixamp.expandPaths(paths);
    if (tracks.length) addTracks(tracks);
    else if (paths.length) showMessage('NO SUPPORTED FILES');
}
// Fajlovi otvoreni iz Caje: dodaju se ako ih nema i prvi odmah kreće.
function openFromSystem(files) {
    if (!files?.length) return;
    const known = new Map(playlist.map(track => [track.path, track]));
    const added = addTracks(files.filter(file => !known.has(file.path)));
    const first = known.get(files[0].path) || added.find(track => track.path === files[0].path);
    if (first) playOrSkip(playlist.indexOf(first));
}

const menus = {
    add: () => [
        { id: 'add-files', label: 'Add files…' },
        { id: 'add-folder', label: 'Add folder…' }
    ],
    remove: () => [
        { id: 'remove-selected', label: 'Remove selected', enabled: selectedTracks.size > 0 },
        { id: 'crop', label: 'Keep only selected', enabled: selectedTracks.size > 0 },
        { id: 'remove-missing', label: 'Remove unavailable files', enabled: selectMissing().length > 0 },
        { type: 'separator' },
        { id: 'clear', label: 'Clear playlist…', enabled: playlist.length > 0 }
    ],
    select: () => [
        { id: 'select-all', label: 'Select all' },
        { id: 'select-none', label: 'Select none' },
        { id: 'select-invert', label: 'Invert selection' }
    ],
    misc: () => [
        { id: 'sort-title', label: 'Sort by title' },
        { id: 'sort-path', label: 'Sort by path and filename' },
        { id: 'reverse', label: 'Reverse order' },
        { id: 'randomize', label: 'Randomize order' },
        { type: 'separator' },
        { id: 'move-up', label: 'Move selected up (Alt+Up)', enabled: selectedTracks.size > 0 },
        { id: 'move-down', label: 'Move selected down (Alt+Down)', enabled: selectedTracks.size > 0 },
        { type: 'separator' },
        { id: 'rescan', label: 'Reload track information' }
    ],
    list: () => [
        { id: 'open-m3u', label: 'Open M3U playlist…' },
        { id: 'save-m3u', label: 'Save as M3U…', enabled: playlist.length > 0 },
        { type: 'separator' },
        ...playlists.map(item => ({
            id: `playlist:${item.id}`, label: item.name, type: 'checkbox', checked: item.id === activePlaylistId
        })),
        { type: 'separator' },
        { id: 'playlist-new', label: 'New playlist…' },
        { id: 'playlist-rename', label: 'Rename playlist…' },
        { id: 'playlist-delete', label: 'Delete playlist…', enabled: playlists.length > 1 }
    ],
    track: () => [
        { id: 'play-selected', label: 'Play' },
        { id: 'show-in-folder', label: 'Show in folder' },
        { type: 'separator' },
        { id: 'remove-selected', label: 'Remove from playlist' }
    ],
    presets: () => presetMenu(),
    options: () => optionsMenu()
};

const commands = {
    'add-files': () => openButton.click(),
    'add-folder': async () => addTracks(await window.veggixamp.openAudioFolder()),
    'remove-selected': removeSelectedTracks,
    crop: () => removeTracks(playlist.filter(track => !selectedTracks.has(track))),
    'remove-missing': () => removeTracks(selectMissing()),
    clear: () => { if (playlist.length) openPlaylistModal('clear'); },
    'select-all': () => selectTracks(playlist),
    'select-none': () => selectTracks([]),
    'select-invert': () => selectTracks(playlist.filter(track => !selectedTracks.has(track))),
    'sort-title': () => sortPlaylist(displayName),
    'sort-path': () => sortPlaylist(track => track.path),
    reverse: () => replaceOrder([...playlist].reverse()),
    randomize: randomizePlaylist,
    'move-up': () => moveSelected(-1),
    'move-down': () => moveSelected(1),
    rescan: async () => {
        playlist.forEach(track => { track.scanned = false; });
        await checkMissingFiles(playlist);
        await loadMetadata();
        showMessage('TRACK INFORMATION UPDATED');
    },
    'open-m3u': async () => {
        const list = await window.veggixamp.openPlaylist();
        if (list) await createPlaylist(list.name, list.tracks);
    },
    'save-m3u': async () => {
        const tracks = playlist.map(({ path, name, title, artist, duration }) => ({ path, name, title, artist, duration }));
        if (await window.veggixamp.savePlaylist(activePlaylist().name, tracks)) showMessage('PLAYLIST SAVED');
    },
    'playlist-new': () => openPlaylistModal('new'),
    'playlist-rename': () => openPlaylistModal('rename'),
    'playlist-delete': () => { if (playlists.length > 1) openPlaylistModal('delete'); },
    'play-selected': () => { const [track] = selectedTracks; if (track) playTrack(playlist.indexOf(track)); },
    'show-in-folder': () => { const [track] = selectedTracks; if (track) window.veggixamp.showInFolder(track.path); },
    'preset-save': () => openPlaylistModal('preset')
};
// Komande sa parametrom, npr. "playlist:abc" ili "preset:3".
const commandsWithValue = {
    playlist: id => selectPlaylist(id),
    preset: index => applyPreset(builtInPresets[index]),
    'user-preset': index => applyPreset(userPresets[index]),
    'preset-delete': index => { userPresets.splice(Number(index), 1); saveState(); }
};

async function runCommand(id) {
    const [name, ...rest] = String(id).split(':');
    const action = rest.length ? commandsWithValue[name] : commands[name];
    try { await action?.(rest.join(':')); }
    catch (error) { console.error(error); showMessage('OPERATION FAILED', 4000); }
}
async function openMenu(name, windowName) {
    const id = await window.veggixamp.popupMenu(menus[name](), windowName);
    if (id) await runCommand(id);
}

document.querySelectorAll('[data-menu]').forEach(button => {
    button.addEventListener('click', () => openMenu(button.dataset.menu, 'playlist'));
});
$('eq-presets').addEventListener('click', () => openMenu('presets', winampModeEnabled ? 'equalizer' : 'main'));
playlistItems.addEventListener('contextmenu', event => {
    const index = rowIndex(event);
    if (index === -1) return;
    event.preventDefault();
    event.stopPropagation();
    if (!selectedTracks.has(playlist[index])) selectTrack(index);
    openMenu('track', winampModeEnabled ? 'playlist' : 'main');
});
