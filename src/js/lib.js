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

    return { formatTime, fileFormat, bandRanges, ShuffleOrder };
});
