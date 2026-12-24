// Source priority breaks close ties. Timing never adds to the text score.
const StrokiSelection = (() => {
  const sources = ["LRCLIB", "NetEase"];
  const label = s => s;
  const heading = s => /^\[[^\]]+\]$/.test(s.trim());
  const lyric = s => !heading(s) && /[\p{L}\p{N}]/u.test(s);
  const norm = s => s.normalize("NFKC").toLowerCase().replace(/ё/g,"е")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const rowTexts = s => s.split(/\r?\n/).map(row=>row.trim()).filter(lyric);
  const noise = /https?:\/\/|www\.|you might also like|^.{0,50}\d+\s+contributors?\b|^\d*embed$|^(реклама|скачать бесплатно|перевод песни|lyrics by|produced by|written by)(?:[\s:]+|$)/iu;
  function inspect(item) {
    const plain = item.plain?.trim() || item.lines.map(r=>r.text).join("\n").trim();
    const rows = rowTexts(plain);
    const normalized = rows.map(norm);
    const vocab = new Set(normalized.filter((_,i)=>!noise.test(rows[i])).flatMap(s=>s.split(" ")));
    const structure = (plain.split("\n").some(heading) ? 6 : 0) + (/\n\s*\n/.test(plain) ? 2 : 0);
    const pollution = rows.filter(s=>noise.test(s)).length;
    const long = rows.filter(s=>s.length>140).length;
    const priority = (sources.length - sources.indexOf(item.source)) * 4;
    const base = priority + structure - Math.min(50,pollution*20) -
      25*long/Math.max(1,rows.length) - (rows.length===1 && plain.length>90 ? 30 : 0);
    return {item,plain,rows,normalized,vocab,base};
  }
  function rank(items) {
    const candidates=items.map(inspect).filter(c=>c.vocab.size);
    // Prefer a fuller version when another provider confirms much of its vocabulary.
    // Duplicate lines alone must not make a version win.
    for (const c of candidates) {
      let penalty=0, agreement=0;
      for (const other of candidates) {
        if(c===other)continue;
        let common=0;
        for (const w of c.vocab) if(other.vocab.has(w))common++;
        const overlap=common/Math.min(c.vocab.size,other.vocab.size);
        agreement+=common/Math.max(c.vocab.size,other.vocab.size);
        const coverage=c.vocab.size/other.vocab.size;
        if(overlap>=0.45 && coverage<0.8)
          penalty=Math.max(penalty,(1-coverage)*46);
        if(c.rows.length<3 && other.rows.length>8)penalty=Math.max(penalty,28);
      }
      c.score=c.base-penalty+agreement*5;
    }
    return candidates.sort((a,b)=>b.score-a.score);
  }
  function choose(items, preference) {
    const ranked=rank(items);
    const chosen=ranked.find(c=>c.item.source===preference) || ranked[0];
    if(!chosen)return items.find(i=>i.instrumental)||null;
    // Keep the chosen wording and layout. Borrow timestamps only for a complete,
    // ordered line match, including repetitions. Never reflow the visible lyrics.
    let lines=[],timingSource="";
    for(const other of [chosen,...ranked.filter(c=>c!==chosen)]) {
      const timed=other.item.lines.filter(r=>lyric(r.text));
      if(timed.length!==chosen.rows.length||!timed.every((r,i)=>norm(r.text)===chosen.normalized[i]))continue;
      lines=timed.map((r,line)=>({...r,line,text:chosen.rows[line]}));
      timingSource=other.item.source;
      break;
    }
    return {...chosen.item,plain:chosen.plain,lines,timingSource};
  }
  return {sources,label,heading,lyric,rowTexts,rank,choose};
})();
