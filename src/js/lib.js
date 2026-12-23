// Čista logika bez DOM-a: koristi je player.js, a proverava test/lib.test.js.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.VeggixLib = factory();
})(typeof self !== 'undefined' ? self : this, () => {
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

    // Naziv za prikaz: tag ako postoji, inače ime fajla bez ekstenzije.
    function displayName(track) {
        if (!track) return '';
        if (track.title) return track.artist ? `${track.artist} - ${track.title}` : track.title;
        return String(track.name || '').replace(/\.[a-z0-9]{2,5}$/i, '');
    }

    /* ---------- M3U ---------- */

    // Vraća [{ location, title, duration }]; location je onakav kakav piše u fajlu.
    function parseM3U(text) {
        const entries = [];
        let info = {};
        String(text).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).forEach(raw => {
            const line = raw.trim();
            if (!line) return;
            if (line.startsWith('#')) {
                const match = line.match(/^#EXTINF:\s*(-?[\d.]+)[^,]*,(.*)$/i);
                if (match) info = { duration: Number(match[1]) > 0 ? Number(match[1]) : undefined, title: match[2].trim() || undefined };
                return;
            }
            entries.push({ location: line, ...info });
            info = {};
        });
        return entries;
    }

    function formatM3U(tracks) {
        const lines = ['#EXTM3U'];
        tracks.forEach(track => {
            const title = displayName(track).replace(/[\r\n]+/g, ' ');
            lines.push(`#EXTINF:${Math.round(track.duration || -1)},${title}`, track.path);
        });
        return `${lines.join('\n')}\n`;
    }

    /* ---------- Prozori: lepljenje i grupe ---------- */

    const right = r => r.x + r.width;
    const bottom = r => r.y + r.height;
    const overlapX = (a, b) => Math.min(right(a), right(b)) - Math.max(a.x, b.x);
    const overlapY = (a, b) => Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y);

    // Najmanji pomeraj koji ivice prozora poravnava sa drugim prozorom ili ivicom ekrana.
    function snapDelta(moving, fixed, area, threshold = 12) {
        const horizontal = [];
        const vertical = [];
        moving.forEach(m => {
            if (area) {
                horizontal.push(area.x - m.x, right(area) - right(m));
                vertical.push(area.y - m.y, bottom(area) - bottom(m));
            }
            fixed.forEach(f => {
                if (overlapY(m, f) >= -threshold) {
                    horizontal.push(right(f) - m.x, f.x - right(m), f.x - m.x, right(f) - right(m));
                }
                if (overlapX(m, f) >= -threshold) {
                    vertical.push(bottom(f) - m.y, f.y - bottom(m), f.y - m.y, bottom(f) - bottom(m));
                }
            });
        });
        const best = values => values.reduce(
            (result, value) => Math.abs(value) <= threshold && (result === null || Math.abs(value) < Math.abs(result)) ? value : result, null) || 0;
        return { dx: best(horizontal), dy: best(vertical) };
    }

    function areDocked(a, b) {
        const sideBySide = (right(a) === b.x || right(b) === a.x) && overlapY(a, b) > 0;
        const stacked = (bottom(a) === b.y || bottom(b) === a.y) && overlapX(a, b) > 0;
        return sideBySide || stacked;
    }

    // Imena svih prozora koji su, direktno ili preko drugih, spojeni sa početnim.
    function dockedGroup(start, rects) {
        const group = [start];
        for (let i = 0; i < group.length; i++) {
            Object.keys(rects).forEach(name => {
                if (!group.includes(name) && areDocked(rects[group[i]], rects[name])) group.push(name);
            });
        }
        return group;
    }

    // Prozori naslagani neposredno ispod datog (glavni prozor se nikad ne gura).
    function stackedBelow(name, rects) {
        const found = [];
        const queue = [rects[name]];
        while (queue.length) {
            const current = queue.shift();
            Object.keys(rects).forEach(other => {
                if (other === name || other === 'main' || found.includes(other)) return;
                if (rects[other].y === bottom(current) && overlapX(rects[other], current) > 0) {
                    found.push(other);
                    queue.push(rects[other]);
                }
            });
        }
        return found;
    }

    /* ---------- Ekvilajzer ---------- */

    const EQ_FREQUENCIES = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000];

    // Stara podešavanja sa 4 opsega (250, 1K, 4K, 12K) prevodi na 10 opsega.
    function migrateEqualizer(values) {
        const list = (Array.isArray(values) ? values : []).map(Number);
        if (list.some(value => !Number.isFinite(value))) return new Array(10).fill(0);
        if (list.length === 10) return list;
        const four = list.length === 5 ? list.slice(1) : list;
        if (four.length !== 4) return new Array(10).fill(0);
        const from = [250, 1000, 4000, 12000].map(Math.log);
        return EQ_FREQUENCIES.map(frequency => {
            const x = Math.log(frequency);
            if (x <= from[0]) return four[0];
            if (x >= from[3]) return four[3];
            const i = from.findIndex((_, k) => x >= from[k] && x <= from[k + 1]);
            const t = (x - from[i]) / (from[i + 1] - from[i]);
            return Math.round(four[i] + (four[i + 1] - four[i]) * t);
        });
    }

    /* ---------- Tekst za bitmap font skinova ---------- */

    const CYRILLIC = {
        а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'dj', е: 'e', ж: 'z', з: 'z', и: 'i', ј: 'j', к: 'k',
        л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'c', у: 'u',
        ф: 'f', х: 'h', ц: 'c', ч: 'c', џ: 'dz', ш: 's', й: 'j', ы: 'y', э: 'e', ю: 'ju', я: 'ja', щ: 's', ь: '', ъ: ''
    };
    function toSkinText(text) {
        return String(text).toLowerCase()
            .replace(/[\u0400-\u04ff]/g, letter => CYRILLIC[letter] ?? '?')
            .replace(/đ/g, 'dj').replace(/ß/g, 'ss').replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/æ/g, 'ae')
            .replace(/[–—]/g, '-').replace(/[’‘`]/g, "'").replace(/[“”„]/g, '"')
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }

    // Deli spektar na logaritamske opsege, kako ih čuje uvo.
    function bandRanges(count, binCount, sampleRate, low = 50, high = 16000) {
        const binWidth = sampleRate / 2 / binCount;
        const top = Math.min(high, sampleRate / 2);
        const edge = i => low * Math.pow(top / low, i / count);
        const ranges = [];
        let previousEnd = 1;
        for (let i = 0; i < count; i++) {
            const start = Math.min(binCount - 1, Math.max(previousEnd, Math.floor(edge(i) / binWidth)));
            const end = Math.min(binCount, Math.max(start + 1, Math.floor(edge(i + 1) / binWidth)));
            ranges.push([start, end]);
            previousEnd = end;
        }
        return ranges;
    }

    // Svaka pesma se pušta tačno jednom pre novog mešanja; pamti i istoriju za PREVIOUS.
    class ShuffleOrder {
        constructor(random = Math.random) {
            this.random = random;
            this.queue = [];
            this.history = [];
        }
        reset(tracks, current = null) {
            this.history = [];
            this.refill(tracks, current);
        }
        refill(tracks, current = null) {
            this.queue = tracks.filter(track => track !== current);
            for (let i = this.queue.length - 1; i > 0; i--) {
                const j = Math.floor(this.random() * (i + 1));
                [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
            }
        }
        add(tracks) {
            tracks.forEach(track => {
                this.queue.splice(Math.floor(this.random() * (this.queue.length + 1)), 0, track);
            });
        }
        remove(track) {
            this.queue = this.queue.filter(item => item !== track);
            this.history = this.history.filter(item => item !== track);
        }
        markPlayed(track) {
            this.queue = this.queue.filter(item => item !== track);
        }
        remember(track) {
            this.history.push(track);
            if (this.history.length > 500) this.history.shift();
        }
        next() { return this.queue.shift() || null; }
        previous(current) {
            const track = this.history.pop() || null;
            if (track && current) this.queue.unshift(current);
            return track;
        }
    }

    return {
        formatTime, fileFormat, displayName, parseM3U, formatM3U,
        snapDelta, areDocked, dockedGroup, stackedBelow,
        EQ_FREQUENCIES, migrateEqualizer, toSkinText, bandRanges, ShuffleOrder
    };
});
