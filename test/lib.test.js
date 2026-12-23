const test = require('node:test');
const assert = require('node:assert/strict');
const {
    formatTime, fileFormat, displayName, parseM3U, formatM3U, snapDelta, dockedGroup, stackedBelow,
    migrateEqualizer, toSkinText, bandRanges, ShuffleOrder
} = require('../src/js/lib.js');

test('formatTime', () => {
    assert.equal(formatTime(0), '00:00');
    assert.equal(formatTime(200.9), '03:20');
    assert.equal(formatTime(NaN), '00:00');
});

test('fileFormat', () => {
    assert.equal(fileFormat('a.b.mp3'), 'MP3');
    assert.equal(fileFormat('bez-ekstenzije'), 'UNKNOWN');
});

test('bandRanges: opsezi su neprazni, rastući i unutar spektra', () => {
    for (const count of [16, 19]) {
        const ranges = bandRanges(count, 1024, 48000);
        assert.equal(ranges.length, count);
        ranges.forEach(([start, end], i) => {
            assert.ok(end > start && end <= 1024);
            if (i) assert.ok(start >= ranges[i - 1][1]);
        });
    }
});

test('ShuffleOrder pušta svaku pesmu tačno jednom', () => {
    const tracks = Array.from({ length: 20 }, (_, i) => ({ i }));
    const order = new ShuffleOrder();
    order.reset(tracks, tracks[0]);
    const played = [];
    for (let track; (track = order.next());) played.push(track);
    assert.equal(played.length, 19);
    assert.equal(new Set(played).size, 19);
    assert.ok(!played.includes(tracks[0]));
});

test('ShuffleOrder: PREVIOUS pa NEXT vraća na istu pesmu', () => {
    const [a, b, c] = [{ n: 'a' }, { n: 'b' }, { n: 'c' }];
    const order = new ShuffleOrder();
    order.reset([a, b, c], a);
    const second = order.next();
    order.remember(a);
    assert.equal(order.previous(second), a);
    assert.equal(order.next(), second);
});

test('ShuffleOrder: uklonjena pesma se ne pojavljuje', () => {
    const [a, b, c] = [{}, {}, {}];
    const order = new ShuffleOrder();
    order.reset([a, b, c], a);
    order.remove(b);
    assert.equal(order.next(), c);
    assert.equal(order.next(), null);
});

test('displayName koristi tagove, pa ime fajla', () => {
    assert.equal(displayName({ name: 'x.mp3', title: 'T', artist: 'A' }), 'A - T');
    assert.equal(displayName({ name: 'Moja pesma.v2.flac' }), 'Moja pesma.v2');
});

test('M3U: čitanje i pisanje', () => {
    const entries = parseM3U('\uFEFF#EXTM3U\r\n#EXTINF:123,Ime - Naslov, deo 2\r\n../a b.mp3\r\n\r\nc.ogg\r\n');
    assert.deepEqual(entries, [
        { location: '../a b.mp3', duration: 123, title: 'Ime - Naslov, deo 2' },
        { location: 'c.ogg' }
    ]);
    const back = parseM3U(formatM3U([{ path: '/m/x.mp3', name: 'x.mp3', duration: 9.6, title: 'Š' }]));
    assert.deepEqual(back, [{ location: '/m/x.mp3', duration: 10, title: 'Š' }]);
});

test('prozori: lepljenje, grupa i ređanje ispod', () => {
    const main = { x: 100, y: 100, width: 460, height: 172 };
    const near = { x: 107, y: 266, width: 460, height: 150 };
    assert.deepEqual(snapDelta([near], [main], null), { dx: -7, dy: 6 });
    assert.deepEqual(snapDelta([{ ...near, x: 700, y: 600 }], [main], null), { dx: 0, dy: 0 });
    const rects = {
        main,
        equalizer: { x: 100, y: 272, width: 460, height: 150 },
        playlist: { x: 100, y: 422, width: 460, height: 240 }
    };
    assert.deepEqual(dockedGroup('main', rects).sort(), ['equalizer', 'main', 'playlist']);
    assert.deepEqual(stackedBelow('main', rects), ['equalizer', 'playlist']);
    rects.playlist.x = 900;
    assert.deepEqual(dockedGroup('main', rects), ['main', 'equalizer']);
});

test('stara podešavanja ekvilajzera se prevode na 10 opsega', () => {
    assert.deepEqual(migrateEqualizer([6, 6, 6, 6]), new Array(10).fill(6));
    const migrated = migrateEqualizer([75, 12, 0, 0, -12]);
    assert.equal(migrated[0], 12);
    assert.equal(migrated[4], 0);
    assert.equal(migrated[9], -12);
    assert.deepEqual(migrateEqualizer('x'), new Array(10).fill(0));
});

test('naša slova i ćirilica se svode na font skina', () => {
    assert.equal(toSkinText('Đorđe Čvarkov – Žuta'), 'djordje cvarkov - zuta');
    assert.equal(toSkinText('Љубав Њ'), 'ljubav nj');
});
