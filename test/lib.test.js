const test = require('node:test');
const assert = require('node:assert/strict');
const { formatTime, fileFormat, bandRanges, ShuffleOrder } = require('../src/js/lib.js');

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
