// Alternative when LRCLIB has no matching timed entry. No Spotify tokens.
const StrokiExtra = (() => {
  const api = "https://music.xianqiao.wang/neteaseapiv2/";
  const norm = v => String(v||"").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
  // Verified catalogue IDs for ambiguous NetEase search results. No lyrics bundled.
  const savedTexts = {}; // local NetEase cache
  const aliases = [
    ["onda andar","wonderland33","toy robots",183307,3469407128],
    ["onda andar","wonderland33","come home",168175,3469406546]
  ];
  async function lookup(track,signal) {
    const ctl = new AbortController();
    const abort = ()=>ctl.abort();
    if(signal.aborted)return;
    signal.addEventListener("abort",abort);
    const timeout = setTimeout(abort,7000);
    async function request(path) {
      // Cache entries on this endpoint sometimes retain the CORS origin of a different app.
      const client = location.hostname.endsWith(".spotify.com") ? "stroki-spotify" : "stroki-web";
      const response = await fetch(api+path+"&client="+client,
        {credentials:"omit",referrerPolicy:"no-referrer",signal:ctl.signal});
      if(!response.ok)return null;
      return response.json();
    }
    try {
      const close = ms => !track.duration || Math.abs(ms-track.duration)<=3500;
      let id = aliases.find(([artist,album,title,ms])=>norm(track.title)===title && norm(track.artist)===artist &&
        (!track.album || norm(track.album)===album || !!track.duration) && close(ms))?.[4];
      if(!id){
        const result = await request("search?limit=10&type=1&keywords="+encodeURIComponent(track.artist+" "+track.title));
        const match = result?.result?.songs?.find(s => norm(s.name)===norm(track.title) &&
          s.artists?.some(a=>norm(a.name)===norm(track.artist)) && close(s.duration));
        id = match?.id;
      }
      if(!Number.isSafeInteger(id))return;
      const data = savedTexts[id] ? {lrc:{lyric:savedTexts[id]}} : await request("lyric?id="+id);
      const raw = data?.lrc?.lyric;
      if(!raw || data?.nolyric || data?.uncollected)return;
      const lines = StrokiProvider.parseLrc(raw);
      const plain = raw.split(/\r?\n/).map(s=>s.trim()).filter(s=>
        !/^(?:作词|作曲|编曲|制作人|混音|母带)\s*[:：]/.test(s) && !/^\[(?:ar|ti|by|al|offset):/i.test(s)).join("\n").trim();
      if(lines.length || plain) return {source:"NetEase",lines,plain:lines.length?"":plain};
    } catch { /* Keep an existing plain result or show the primary error. */ }
    finally { clearTimeout(timeout); signal.removeEventListener("abort",abort); }
  }
  return {lookup};
})();
