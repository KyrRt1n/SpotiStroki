const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const source = readFileSync(__dirname + "/../sources/app/provider.js", "utf8");
function provider(fetch) {
  return new Function("fetch", source + "\nreturn StrokiProvider;")(fetch);
}
const track = { title: "Ночь", artist: "Артист", album: "Демо", key: "spotify:track:test", duration: 127400 };
const data = { trackName: track.title, artistName: track.artist, albumName: track.album, duration: 127 };
const song = { ...data, syncedLyrics: "[00:03.81]Тест\n[00:10]Строка" };
const ok = obj => Response.json(obj);

test("metadata, album cover and ad/episode filtering", () => {
  const { readTrack } = provider();
  const item = { uri: track.key, metadata: { title: track.title, artist_name: track.artist,
    album_title: track.album, duration: "127400", image_url: "spotify:image:abc456" } };
  assert.deepEqual(readTrack({ data: { item } }), { ...track, uri: track.key, cover: "https://i.scdn.co/image/abc456" });
  assert.equal(readTrack({ data: null }), null);
  for (const uri of ["spotify:episode:abc", "spotify:ad:abc"]) {
    assert.equal(readTrack({ data: { item: { ...item, uri } } }), null);
  }
  assert.equal(readTrack({ data: { item: { ...item, isAd: true } } }), null);
  assert.equal(readTrack({ data: { item: { uri: track.key, name: "Name", artists: [{ name: "Artist" }] } },
    getDuration: () => 123456 }).duration, 123456);
});

test("LRC precision, repeated and simultaneous tags, offsets, enhanced LRC, pauses and seeks", () => {
  const { parseLrc, activeIndex } = provider();
  const lines = parseLrc("[ar:test]\r\n[offset:+100]\n[01:10.003][00:02.1] <00:02.10>Первая\n[00:02.10]Вторая\n[00:10]\n[00:61]x");
  assert.deepEqual(lines, [{ time: 2000, text: "Первая\nВторая" }, { time: 9900, text: "" },
    { time: 69903, text: "Первая" }]);
  assert.deepEqual([0, 1999, 2000, 9899, 9900, 80000, 2001].map(ms => activeIndex(lines, ms)), [-1, -1, 0, 0, 1, 2, 0]);
  assert.equal(parseLrc("[offset:-200]\n[00:01.20]x")[0].time, 1400);
  assert.deepEqual(parseLrc("[00:10]   \nОбычный текст"), []);
  assert.equal(activeIndex([], 0), -1);
});

test("exact query, no Spotify lyrics request, memory cache and refresh", async () => {
  let hits = 0;
  const api = provider(async (input, options) => {
    hits++;
    const url = new URL(input);
    assert.equal(url.origin + url.pathname, "https://lrclib.net/api/get");
    assert.deepEqual(Object.fromEntries(url.searchParams), { track_name: track.title, artist_name: track.artist,
      album_name: track.album, duration: "127" });
    assert.equal(options.credentials, "omit");
    assert.ok(options.headers["X-User-Agent"].startsWith("Stroki/"));
    return ok(song);
  });
  assert.equal((await api.lookup(track)).lines.length, 2);
  await api.lookup(track);
  assert.equal(hits, 1);
  api.clearCache(track.key);
  await api.lookup(track);
  assert.equal(hits, 2);
});

test("search prefers synced, rejects wrong artists, live versions and implausible durations", async () => {
  const api = provider(async url => url.includes("/get?") ? ok({ ...data, plainLyrics: "Обычный текст" })
    : ok([{ ...song, artistName: "Артист 2" }, { ...song, duration: 160 }, { ...song, trackName: "Ночь (Live)" },
      { ...song, artistName: "Артист feat. Кто-то", syncedLyrics: "[00:02]Верный" }]));
  const result = await api.lookup({ ...track, title: "Ночь - 2020 Remaster" });
  assert.equal(result.lines[0].text, "Верный");
});

test("missing, plain and instrumental statuses", async () => {
  const empty = provider(async url => url.includes("/get?") ? new Response(null, { status: 404 }) : ok([]));
  assert.deepEqual(await empty.lookup(track), { lines: [], plain: "", instrumental: false });
  const plain = provider(async url => url.includes("/get?") ? ok({ ...data, plainLyrics: "Текст" }) : ok([]));
  assert.equal((await plain.lookup(track)).plain, "Текст");
  const instrumental = provider(async () => ok({ ...data, instrumental: true }));
  assert.equal((await instrumental.lookup(track)).instrumental, true);
});

test("cancel in-flight fetch and skip subsequent search", async () => {
  let hits = 0;
  const controller = new AbortController();
  const api = provider(async (_, { signal }) => {
    hits++;
    controller.abort();
    signal.throwIfAborted();
  });
  await assert.rejects(api.lookup(track, controller.signal), { name: "AbortError" });
  assert.equal(hits, 1);
});

test("honor Retry-After on 429 and 503", async () => {
  for (const status of [429, 503]) {
    let hits = 0;
    const api = provider(async () => {
      hits++;
      return new Response(null, { status, headers: { "Retry-After": "10" } });
    });
    await assert.rejects(api.lookup(track), /ограничил/);
    await assert.rejects(api.lookup(track), /ограничил/);
    assert.equal(hits, 1);
  }
});
