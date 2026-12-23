// Rad sa fajlovima: muzika, tagovi, M3U liste i skinovi. Sve radi u glavnom procesu.
const { app } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const { fileURLToPath, pathToFileURL } = require('url');
const { unzipSync } = require('fflate');
const { parseM3U, formatM3U } = require('../src/js/lib.js');

const AUDIO_EXTENSIONS = ['mp3', 'wav', 'ogg', 'oga', 'flac', 'm4a', 'aac', 'opus'];
const PLAYLIST_EXTENSIONS = ['m3u', 'm3u8'];
const MAX_SKIN_FILE = 16 * 1024 * 1024;

const extension = filePath => path.extname(filePath).slice(1).toLowerCase();
const isAudio = filePath => AUDIO_EXTENSIONS.includes(extension(filePath));
const isPlaylist = filePath => PLAYLIST_EXTENSIONS.includes(extension(filePath));
const toTrack = filePath => ({ path: filePath, name: path.basename(filePath) });

async function getAudioFile(filePath) {
    if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) return null;
    try {
        const info = await fs.stat(filePath);
        if (!info.isFile()) return null;
        return { url: pathToFileURL(filePath).href, size: info.size };
    } catch {
        return null;
    }
}

async function findMissing(filePaths) {
    if (!Array.isArray(filePaths)) return [];
    const missing = [];
    for (const filePath of filePaths) {
        if (typeof filePath !== 'string') continue;
        try { await fs.access(filePath); } catch { missing.push(filePath); }
    }
    return missing;
}

function decodeText(buffer) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
    // Stare M3U liste sa naših prostora su najčešće u Windows-1250.
    catch { return new TextDecoder('windows-1250').decode(buffer); }
}

async function readM3U(filePath) {
    const folder = path.dirname(filePath);
    const tracks = [];
    for (const entry of parseM3U(decodeText(await fs.readFile(filePath)))) {
        let location = entry.location;
        if (/^file:/i.test(location)) {
            try { location = fileURLToPath(location); } catch { continue; }
        } else if (/^[a-z][a-z0-9+.-]+:\/\//i.test(location)) {
            continue; // Internet strimovi nisu podržani.
        }
        if (!path.isAbsolute(location) && location.includes('\\')) location = location.replaceAll('\\', '/');
        const track = toTrack(path.resolve(folder, location));
        if (entry.title) track.title = entry.title;
        if (entry.duration) track.duration = entry.duration;
        tracks.push(track);
    }
    return tracks;
}

function writeM3U(filePath, tracks) {
    return fs.writeFile(filePath, formatM3U(tracks), 'utf8');
}

// Fajlove, foldere (sa podfolderima) i M3U liste pretvara u spisak pesama.
async function expandPaths(filePaths) {
    const tracks = [];
    const compare = new Intl.Collator('sr-Latn', { numeric: true }).compare;

    async function visit(filePath, depth, listed) {
        let info;
        try { info = await fs.stat(filePath); } catch { return; }
        if (info.isDirectory()) {
            if (depth > 12) return;
            const names = await fs.readdir(filePath).catch(() => []);
            for (const name of names.filter(item => !item.startsWith('.')).sort(compare)) {
                await visit(path.join(filePath, name), depth + 1, true);
            }
        } else if (isAudio(filePath)) {
            tracks.push(toTrack(filePath));
        } else if (isPlaylist(filePath) && !listed) {
            // Liste unutar foldera se preskaču da se pesme ne bi duplirale.
            tracks.push(...await readM3U(filePath).catch(() => []));
        }
    }

    for (const filePath of Array.isArray(filePaths) ? filePaths : []) {
        if (typeof filePath === 'string' && path.isAbsolute(filePath)) await visit(filePath, 0, false);
    }
    return tracks;
}

let metadataLibrary = null;
async function readMetadata(filePaths) {
    metadataLibrary ??= import('music-metadata');
    const { parseFile } = await metadataLibrary;
    const results = [];
    for (const filePath of Array.isArray(filePaths) ? filePaths.slice(0, 100) : []) {
        try {
            const { common, format } = await parseFile(filePath, { skipCovers: true });
            const number = value => Number.isFinite(value) && value > 0 ? value : undefined;
            results.push({
                title: common.title?.trim() || undefined,
                artist: common.artist?.trim() || undefined,
                duration: number(format.duration),
                kbps: number(Math.round((format.bitrate || 0) / 1000)),
                khz: number(Math.round((format.sampleRate || 0) / 1000)),
                channels: number(format.numberOfChannels)
            });
        } catch {
            results.push(null);
        }
    }
    return results;
}

// Argumenti komandne linije: putanje ili file:// adrese (tako ih šalje Caja).
function pathsFromArguments(args, cwd) {
    return args.filter(arg => typeof arg === 'string' && arg && !arg.startsWith('-')).map(arg => {
        if (/^file:/i.test(arg)) {
            try { return fileURLToPath(arg); } catch { return null; }
        }
        return path.resolve(cwd, arg);
    }).filter(Boolean);
}

/* ---------- Skinovi ---------- */

const bundledSkins = path.join(__dirname, '..', 'src', 'skins');
const userSkins = () => path.join(app.getPath('userData'), 'skins');
const isSkin = name => /\.(wsz|zip)$/i.test(name);

async function listSkins() {
    const names = await fs.readdir(userSkins()).catch(() => []);
    return names.filter(isSkin).sort((a, b) => a.localeCompare(b));
}

// Vraća { ime fajla malim slovima: sadržaj }; samo slike i opise, bez podfoldera.
async function loadSkin(name) {
    const folder = name === null ? bundledSkins : userSkins();
    const file = path.join(folder, name === null ? 'Veggix.wsz' : path.basename(String(name)));
    const files = {};
    const unpacked = unzipSync(new Uint8Array(await fs.readFile(file)), {
        filter: entry => /\.(bmp|png|txt)$/i.test(entry.name) && entry.originalSize <= MAX_SKIN_FILE
    });
    Object.entries(unpacked).forEach(([entry, content]) => {
        files[entry.split(/[\\/]/).pop().toLowerCase()] = content;
    });
    return files;
}

async function importSkin(filePath) {
    if (typeof filePath !== 'string' || !isSkin(filePath)) throw new Error('Not a skin file');
    const files = unzipSync(new Uint8Array(await fs.readFile(filePath)), {
        filter: entry => /(^|[\\/])main\.(bmp|png)$/i.test(entry.name) && entry.originalSize <= MAX_SKIN_FILE
    });
    if (!Object.keys(files).length) throw new Error('Skin has no main.bmp');
    await fs.mkdir(userSkins(), { recursive: true });
    const name = path.basename(filePath);
    const target = path.join(userSkins(), name);
    if (path.resolve(filePath) !== target) await fs.copyFile(filePath, target);
    return name;
}

module.exports = {
    AUDIO_EXTENSIONS, PLAYLIST_EXTENSIONS, getAudioFile, findMissing, readM3U, writeM3U,
    expandPaths, readMetadata, pathsFromArguments, listSkins, loadSkin, importSkin
};
