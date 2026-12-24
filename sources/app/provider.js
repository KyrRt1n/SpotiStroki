// Поиск версий в LRCLIB. Плеер даёт метаданные и позицию.
const StrokiProvider = (() => {
  const cache = new Map();
  const clean = value => typeof value === "string" ? value.trim() : "";
  const normalize = value => clean(value).normalize("NFKD").toLowerCase()
    .replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const baseTitle = title => title
    .replace(/\s*[(\[]\s*(?:feat\.?|ft\.?|featuring|with)\s+[^)\]]+[)\]]/gi, "")
    .replace(/\s*(?:[-–—]|\(|\[)\s*(?:\d{4}\s+)?(?:re-?master(?:ed)?)(?:\s+(?:version|\d{4}))*[)\]]?$/i, "")
    .trim() || title;

  function readTrack(player) {
    const state = player?.data;
    const item = state?.item;
    const meta = item?.metadata || {};
    const uri = clean(item?.uri) || clean(meta.entity_uri);
    if (!/^spotify:(track|local):/.test(uri) || item?.isAd || state?.isAd || String(meta.is_ad) === "true") return null;
    const title = clean(item.name) || clean(meta.title);
    const artist = clean(item.artists?.[0]?.name) || clean(meta.artist_name) || clean(meta.album_artist_name);
    const album = clean(item.album?.name) || clean(meta.album_title);
    if (!title || !artist) return null;
    let duration = Number(item.duration?.milliseconds || item.duration_ms || meta.duration || state.duration);
    if (!duration) {
      try { duration = Number(player.getDuration?.()); } catch { duration = 0; }
    }
    const image = clean(item.album?.images?.[0]?.url) || clean(meta.image_xlarge_url) ||
      clean(meta.image_large_url) || clean(meta.image_url);
    const cover = image.replace(/^spotify:image:([a-f0-9]+)$/i, "https://i.scdn.co/image/$1");
    return { key: uri, uri, title, artist, album,
      duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
      cover: /^https:\/\//i.test(cover) ? cover : "" };
  }

  function parseLrc(raw) {
    if (typeof raw !== "string") return [];
    // Positive LRC offsets make lines appear earlier.
    const offset = Number(raw.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]/im)?.[1] || 0);
    const lines = [];
    for (const row of raw.split(/\r\n?|\n/)) {
      const times = [];
      let rest = row.trim();
      let tag;
      while ((tag = rest.match(/^\[(\d{1,3}):([0-5]?\d)(?:[.:](\d{1,3}))?\]\s*/))) {
        times.push(+tag[1] * 60000 + +tag[2] * 1000 + Number((tag[3] || "").padEnd(3, "0")) - offset);
        rest = rest.slice(tag[0].length);
      }
      const text = rest.replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, "").trim();
      for (const time of times) lines.push({ time: Math.max(0, time), text });
    }
    lines.sort((a, b) => a.time - b.time);
    const merged = [];
    for (const line of lines) {
      const last = merged[merged.length - 1];
      if (last?.time !== line.time) merged.push(line);
      else if (line.text && last.text !== line.text) last.text = [last.text, line.text].filter(Boolean).join("\n");
    }
    return merged.some(line => line.text) ? merged : [];
  }

  function activeIndex(lines, ms) {
    let low = 0, high = lines.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (lines[mid].time <= ms) low = mid + 1;
      else high = mid;
    }
    return low - 1;
  }

  let nextRequest = 0;
  let blockedUntil = 0;
  let queue = Promise.resolve();
  const abortIfNeeded = signal => {
    if (signal?.aborted) throw new DOMException("Запрос отменён", "AbortError");
  };
  const blocked = () => new Error("LRCLIB временно ограничил запросы. Повторите через " +
    Math.max(1, Math.ceil((blockedUntil - Date.now()) / 1000)) + " с.");

  // Serialize lookups across rapid song changes, including manual retries.
  function request(path, params, signal) {
    const run = queue.then(async () => {
      abortIfNeeded(signal);
      if (Date.now() < blockedUntil) throw blocked();
      const wait = nextRequest - Date.now();
      if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
      abortIfNeeded(signal);
      const controller = new AbortController();
      const cancel = () => controller.abort();
      signal?.addEventListener("abort", cancel);
      const timer = setTimeout(cancel, 9000);
      try {
        const response = await fetch("https://lrclib.net/api/" + path + "?" + new URLSearchParams(params), {
          credentials: "omit", referrerPolicy: "no-referrer", signal: controller.signal,
          headers: { "X-User-Agent": "Stroki/1.0 (Spicetify Custom App)" }
        });
        if (response.status === 404) return null;
        if (response.status === 429 || response.status === 503) {
          const retry = response.headers.get("Retry-After");
          const delay = (Number(retry) * 1000 || Date.parse(retry) - Date.now() ||
            (response.status === 429 ? 60000 : 2000));
          blockedUntil = Date.now() + Math.max(1000, delay) * (1 + Math.random() * 0.15);
          throw blocked();
        }
        if (!response.ok) throw new Error("Ошибка LRCLIB (HTTP " + response.status + "). Попробуйте ещё раз.");
        return await response.json();
      } catch (error) {
        abortIfNeeded(signal);
        if (controller.signal.aborted) throw new Error("LRCLIB не ответил за 9 секунд. Попробуйте ещё раз.");
        if (error instanceof TypeError || error instanceof SyntaxError)
          throw new Error("Не удалось получить текст от LRCLIB. Проверьте подключение.");
        throw error;
      } finally {
        nextRequest = Date.now() + 250;
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
      }
    });
    queue = run.catch(() => {});
    return run;
  }

  function candidate(record, track) {
    if (!record || typeof record !== "object") return null;
    const title = clean(record.trackName) || clean(record.name);
    if (normalize(baseTitle(title)) !== normalize(baseTitle(track.title))) return null;
    const artist = normalize(track.artist);
    const actual = normalize(record.artistName);
    const exactArtist = actual === artist;
    if (!exactArtist && !clean(record.artistName).split(/\s*(?:[,;&×]|\b(?:feat\.?|ft\.?|featuring|and|x)\s+)\s*/i)
      .some(name => normalize(name) === artist)) return null;
    const diff = track.duration && Number(record.duration) > 0
      ? Math.abs(Number(record.duration) - track.duration / 1000) : 3;
    if (diff > 5) return null;
    const lines = parseLrc(record.syncedLyrics);
    const plain = clean(record.plainLyrics);
    const instrumental = !lines.length && !plain && record.instrumental === true;
    if (!lines.length && !plain && !instrumental) return null;
    const rowCount = Math.max(lines.filter(l=>l.text).length,plain.split(/\r?\n/).filter(Boolean).length);
    const score = (rowCount ? 20 + Math.min(12,rowCount/2) : 0) + (exactArtist ? 3 : 0) + (lines.length ? 3.1 : 0)
      + (normalize(title) === normalize(track.title) ? 5 : 0)
      + (track.album && normalize(record.albumName) === normalize(track.album) ? 4 : 0) - diff * 2;
    return { score, result: { lines, plain, instrumental } };
  }

  async function lookup(track, signal) {
    abortIfNeeded(signal);
    const cached = cache.get(track.key);
    if (cached && cached.expires > Date.now()) return cached.result;
    const params = { track_name: track.title, artist_name: track.artist };
    if (track.album) params.album_name = track.album;
    const seconds = Math.round(track.duration / 1000);
    if (seconds >= 1 && seconds <= 3600) params.duration = seconds;
    let best = null;
    let failure;
    try {
      best = candidate(await request("get", params, signal), track);
    } catch (error) {
      abortIfNeeded(signal);
      if (Date.now() < blockedUntil) throw error;
      failure = error;
    }
    if (!best?.result.lines.length && !best?.result.instrumental) {
      const search = { track_name: baseTitle(track.title), artist_name: track.artist };
      try {
        const records = await request("search", search, signal);
        if (!Array.isArray(records)) throw new Error("Не удалось прочитать ответ LRCLIB.");
        for (const record of records) {
          const match = candidate(record, track);
          if (match && (!best || match.score > best.score)) best = match;
        }
      } catch (error) {
        abortIfNeeded(signal);
        if (!best) throw error;
      }
    }
    abortIfNeeded(signal);
    if (!best && failure) throw failure;
    const result = best?.result || { lines: [], plain: "", instrumental: false };
    cache.delete(track.key);
    if (cache.size >= 40) cache.delete(cache.keys().next().value);
    cache.set(track.key, { result, expires: Date.now() + (best ? 3600000 : 180000) });
    return result;
  }

  function clearCache(key) {
    if (key === undefined) cache.clear();
    else cache.delete(key);
  }

  return { parseLrc, activeIndex, lookup, readTrack, clearCache };
})();
