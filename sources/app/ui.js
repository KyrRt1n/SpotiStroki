const StrokiUI = (() => {
  const R = Spicetify.React;
  const {createElement: h, useRef, useState, useEffect, useLayoutEffect} = R;
  const player = Spicetify.Player;
  const storeKey = (key, field) => "stroki:v1:" + field + ":" + key;
  function read(key, field) {
    try { return window.localStorage.getItem(storeKey(key, field)) || ""; }
    catch { return ""; }
  }
  function write(key, field, value) {
    try {
      if (value) window.localStorage.setItem(storeKey(key, field), String(value));
      else window.localStorage.removeItem(storeKey(key, field));
      return true;
    } catch {
      Spicetify.showNotification("Не удалось сохранить изменения. Проверьте свободное место.", true);
      return false;
    }
  }
  function icon(name) {
    const paths = {
      dock: "M5 5l14 14M8 19h11V8",
      expand: "M19 19L5 5m0 11V5h11",
      shrink: "M5 12h14",
      restore: "M5 5h14v14H5z",
      close: "M5 5l14 14M19 5L5 19",
      edit: "M15 5l4 4M4 16l13-13 4 4-13 13-5 1z",
      wave: "M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4",
      refresh: "M20 11a8 8 0 1 0-2 7M20 4v7h-7",
      follow: "M3 6h18M8 12h13M3 18h18M2 10l2 2-2 2"
    };
    return h("svg", {width:18,height:18,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",
      strokeWidth:2,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true},h("path",{d:paths[name]}));
  }
  const timeText = ms => Math.floor(ms/60000)+":"+String(Math.floor(ms/1000)%60).padStart(2,"0");
  function fromLines(lines) {
    return lines.map(({time,text}) => "["+timeText(time).padStart(5,"0")+"."+String(time%1000).padStart(3,"0")+"] "+text).join("\n");
  }
  function Center({title, message, children}) {
    return h("div",{className:"stk-center"},icon("wave"),h("strong",null,title),
      message && h("p",null,message),children);
  }
  function progress() {
    try { return player.getProgress() || 0; } catch { return 0; }
  }
  function ScrollText({lines, offset, track, plain}) {
    const scroller = useRef(null);
    const [index,setIndex] = useState(()=>StrokiProvider.activeIndex(lines, progress()+offset));
    const [manual,setManual] = useState(false);
    const display=R.useMemo(()=>{
      if(!plain)return lines.map((row,matched)=>({...row,matched}));
      const rows=StrokiSelection.rowTexts(plain).map(text=>({text,matched:-1}));
      let from=0;
      for(let i=0;i<lines.length;i++){
        const entry=lines[i];let j=Number.isInteger(entry.line)&&rows[entry.line]?.text===entry.text?entry.line:rows.findIndex((r,k)=>k>=from&&r.text===entry.text);
        if(j<0)j=rows.findIndex(r=>r.matched<0&&r.text===entry.text);
        if(j>=0){rows[j]={...entry,matched:i};from=j+1;}
      }
      // Interpolate only BETWEEN measured anchors. Never extrapolate missing sections.
      let left=-1;
      for(let j=0;j<rows.length;j++)if(Number.isFinite(rows[j].time)){
        if(left>=0&&j-left>1){const gap=rows[j].time-rows[left].time,weights=rows.slice(left,j).map(x=>Math.max(1,x.text.split(/\s+/).length)),sum=weights.reduce((a,b)=>a+b,0);if(gap>500*(j-left)&&gap<45000){let acc=0;for(let k=left+1;k<j;k++){acc+=weights[k-left-1];rows[k]={...rows[k],time:Math.round(rows[left].time+gap*acc/sum),estimated:true};}}}
        left=j;
      }
      let cursor=0;
      return plain.split(/\r?\n/).map(s=>{
        const text=s.trim();
        return StrokiSelection.lyric(text)?rows[cursor++]:{text,decoration:true};
      });
    },[lines,plain]);
    const timedDisplay=R.useMemo(()=>display.map((row,i)=>({...row,i})).filter(row=>Number.isFinite(row.time)).sort((a,b)=>a.time-b.time),[display]);
    const activeRow=timedDisplay[index]?.i??-1;
    useEffect(()=>{
      const tick = () => setIndex(StrokiProvider.activeIndex(timedDisplay,progress()+offset));
      tick();
      const id = setInterval(tick, 90);
      return ()=>clearInterval(id);
    },[timedDisplay,offset]);
    useLayoutEffect(()=>{
      const el = scroller.current;
      if(manual) return;
      const center = smooth => {
        const current = el.children[Math.max(activeRow,0)];
        if(!current) return;
        el.scrollTo({top:current.offsetTop - (el.clientHeight-current.offsetHeight)/2,
          behavior:smooth && !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant"});
      };
      center(true);
      let width = el.clientWidth, height = el.clientHeight;
      const obs = new ResizeObserver(()=>{
        if(width !== el.clientWidth || height !== el.clientHeight) {
          width=el.clientWidth; height=el.clientHeight; center(false);
        }
      });
      obs.observe(el);
      return ()=>obs.disconnect();
    },[activeRow,manual,display]);
    const browse = ()=>setManual(true);
    return h("div",{className:"stk-viewport"},
      h("div",{className:"stk-lyrics",ref:scroller,onWheel:browse,onTouchMove:browse,
        onKeyDown:e=>{if(["PageDown","PageUp","ArrowUp","ArrowDown","End","Home","Tab"].includes(e.key))browse();},
        onPointerDown:e=>{if(e.target===scroller.current)browse();}},
        display.map(({time,text,matched,estimated,decoration},i)=>decoration?
          h("div",{key:i,className:text?"stk-section":"stk-gap"},text):h(!Number.isFinite(time)?"div":"button",{key:i,type:!Number.isFinite(time)?undefined:"button",
          className:"stk-line"+(i===activeRow?" stk-current":"")+(activeRow>=0&&i<activeRow?" stk-past":"")+(!Number.isFinite(time)?" stk-unmatched":"")+(estimated?" stk-estimated":""),
          "aria-current":i===activeRow?"true":undefined,
          onClick:!Number.isFinite(time)?undefined:()=>{
            const ms = Math.max(0,Math.min(time-offset,track.duration || Infinity));
            if(player.data?.item?.uri===track.uri) player.seek(Math.round(ms));
            setManual(false);
          }},
          h("span",{className:"stk-time",title:estimated?"Приблизительное время":""},!Number.isFinite(time)?"·":(estimated?"≈":"")+timeText(time)),h("span",{dir:"auto"},text || "•••")))),
      manual && h("button",{className:"stk-button stk-primary stk-follow",onClick:()=>setManual(false)},icon("follow"),"К текущей строке"));
  }
  function PlainScroll({plain,track}) {
    const scroller=useRef(null),content=useRef(null),lead=useRef(null);
    const [manual,setManual]=useState(false);
    const rows=R.useMemo(()=>String(plain||"").trim().split(/\r?\n/),[plain]);
    useLayoutEffect(()=>{
      const el=scroller.current,body=content.current,spacer=lead.current;
      if(!el||!body||!spacer)return;
      let end=0,shift=0,frame=0,timer=0,disposed=false,playing=false;
      let position=progress(),lastMeasured=position,lastTime=performance.now(),lastPoll=-Infinity,correction=0,native=-1;
      function isPlaying(){try{return typeof player.isPlaying==="function"?player.isPlaying():!(player.data?.isPaused??player.data?.is_paused??true);}catch{return false;}}
      function render(){
        if(manual)return;
        const ratio=track.duration>0?Math.max(0,Math.min(1,position/track.duration)):0;
        const target=end*ratio,whole=Math.floor(target);
        if(native!==whole){el.scrollTop=whole;native=el.scrollTop;}
        const nextShift=native-target;
        if(Math.abs(nextShift-shift)>.001){shift=nextShift;body.style.transform="translate3d(0,"+shift.toFixed(3)+"px,0)";}
      }
      function centerOf(row){const a=row.getBoundingClientRect(),b=el.getBoundingClientRect();return a.top-b.top+el.scrollTop-shift+a.height/2;}
      function measure(){
        const first=body.firstElementChild,last=body.lastElementChild,h=el.clientHeight;
        if(!first||!last||!h){end=0;return;}
        const naturalFirst=centerOf(first)-spacer.getBoundingClientRect().height;
        spacer.style.height=Math.max(0,h*.25-naturalFirst)+"px";
        end=Math.max(0,Math.min(el.scrollHeight-h,centerOf(last)-h*.75));
        native=-1;render();
      }
      function poll(now){
        const dt=Math.max(0,Math.min(now-lastTime,250));
        if(playing)position+=dt;
        lastTime=now;
        if(now-lastPoll>=100||!playing){
          const measured=progress(),next=isPlaying(),delta=measured-position;
          // A genuine seek/pause is immediate; small player-clock quantization is eased.
          if(!next||!playing||Math.abs(delta)>650||measured<lastMeasured-250){position=measured;correction=0;}
          else correction=delta;
          lastMeasured=measured;lastPoll=now;playing=next;
        }
        if(playing&&Math.abs(correction)>1){
          const step=Math.max(-dt*.3,Math.min(dt*.3,correction*dt/400));
          position+=step;correction-=step;
        }
        if(track.duration>0)position=Math.max(0,Math.min(track.duration,position));
        render();
        if(disposed||manual)return;
        if(playing)frame=requestAnimationFrame(poll);
        else timer=setTimeout(()=>poll(performance.now()),120);
      }
      measure();
      const observer=new ResizeObserver(measure);observer.observe(el);observer.observe(body);
      if(!manual)poll(performance.now());
      return ()=>{disposed=true;cancelAnimationFrame(frame);clearTimeout(timer);observer.disconnect();body.style.transform="";};
    },[rows,manual,track.duration]);
    const browse=()=>setManual(true);
    return h("div",{className:"stk-viewport"},
      h("div",{className:"stk-plain stk-auto-plain",ref:scroller,tabIndex:0,
        "aria-label":"Текст с плавной прокруткой по длительности трека",
        onWheel:browse,onTouchMove:browse,onPointerDown:browse,
        onKeyDown:e=>{if(["PageDown","PageUp","ArrowUp","ArrowDown","Home","End"," "].includes(e.key))browse();}},
        h("div",{className:"stk-plain-lead",ref:lead,"aria-hidden":true}),
        h("div",{className:"stk-plain-content",ref:content},rows.map((text,i)=>h("div",{className:StrokiSelection.heading(text)?"stk-section":"stk-plain-row",dir:"auto",key:i},text||"\u00a0"))),
        h("div",{className:"stk-plain-tail","aria-hidden":true})),
      manual&&h("button",{className:"stk-button stk-primary stk-follow",onClick:()=>setManual(false)},icon("follow"),"К текущей позиции"));
  }


  const Dock = R.createContext(null);
  function PanelControls({editing=false}) {
    const dock=R.useContext(Dock);
    if(!dock)return null;
    const button=(name,label,onClick)=>h("button",{type:"button",className:"stk-button stk-panel-btn",
      title:label,"aria-label":label,onClick},icon(name));
    if(!dock.side)return button("dock","Перенести текст вправо",dock.toggle);
    return h(R.Fragment,null,
      !editing && (dock.compact?button("restore","Развернуть на всю панель",dock.resize)
        :button("shrink","Уменьшить",dock.resize)),
      button("expand","Вернуть текст в центр",dock.toggle),
      !editing && button("close","Закрыть текст",dock.close));
  }
  const Track=buildSourcePicker(R,Viewer,read,write);
  function Viewer({track,custom,local,data,save,retry,picker}) {
    const {key,title,artist,cover} = track;
    const dock=R.useContext(Dock);
    function openEditor(){
      if(dock?.compact)dock.resize();
      setEditing(true);
    }
    const [offset,setOffset] = useState(()=>Number(read(key,"offset"))||0);
    const [editing,setEditing] = useState(false);
    function shift(value) {
      const ms = Math.max(-30000,Math.min(30000,value));
      if(write(key,"offset",ms))setOffset(ms);
    }
    function saveEditor(raw) {
      if(!save(raw))return false;
      setEditing(false);setOffset(0);
      return true;
    }
    const lines=data?.lines || [];
    const synced = !!lines.length;
    const source = data ? StrokiSelection.label(data.source) || "Нет текста" : "Поиск…";
    let body;
    if(editing) body=h(StrokiEditor,{initial:local?custom:(data?.plain || (synced?fromLines(data.lines):"")),
      onCancel:()=>setEditing(false),onSave:saveEditor});
    else if(!data) body=h(Center,{title:"Сравниваем тексты…"});
    else if(synced) body=h(ScrollText,{lines,offset,track,plain:data.plain||undefined});
    else if(data.plain) body=h(PlainScroll,{plain:data.plain,track});
    else body=h(Center,{title:data.instrumental?"Инструментальный трек":"Текст не найден",
      message:"Вставьте текст или LRC через редактор."},
      h("button",{className:"stk-button",onClick:openEditor},icon("edit"),"Добавить текст"));
    const delay = (offset>0?"+":offset<0?"−":"")+(Math.abs(offset)/1000).toFixed(1).replace(".",",")+" с";
    return h(R.Fragment,null,
      h("div",{className:"stk-head"},
        h("div",{className:"stk-art"},icon("wave"),cover && h("img",{src:cover,alt:"",onError:e=>{e.target.hidden=true;}})),
        h("div",{className:"stk-info"},h("strong",{title,dir:"auto"},title),h("span",{title:artist,dir:"auto"},artist)),
        !editing && h("button",{className:"stk-button stk-edit",title:"Открыть редактор текста","aria-label":"Редактор текста",onClick:openEditor},icon("edit"),h("span",null,"Редактор")),
        h(PanelControls,{editing})),
      !editing && picker(),
      h("div",{className:"stk-body"},body),
      !editing && h("div",{className:"stk-foot"},
        h("div",{className:"stk-source"},
          h("span",{className:synced?"stk-dot stk-on":"stk-dot"}),source,
          data?.plain && !synced && h("span",null," · плавная прокрутка"),
          data?.timingSource && data.timingSource!==data.source && h("span",null,"Метки · "+StrokiSelection.label(data.timingSource)),
          !local && data && h("button",{className:"stk-retry",onClick:retry,title:"Запросить текст заново","aria-label":"Обновить текст"},icon("refresh"))),
        synced && h("div",{className:"stk-offset"},
          h("span",null,"Сдвиг текста"),
          h("button",{title:"Показать текст позже на 0,2 с","aria-label":"Текст позже",onClick:()=>shift(offset-200),disabled:offset<=-30000},"−"),
          h("button",{className:"stk-value",title:"Сбросить сдвиг",onClick:()=>shift(0)},delay),
          h("button",{title:"Показать текст раньше на 0,2 с","aria-label":"Текст раньше",onClick:()=>shift(offset+200),disabled:offset>=30000},"+"))));
  }
  function App({side=false}) {
    const root = useRef(null);
    const [track,setTrack] = useState(()=>StrokiProvider.readTrack(player));
    useEffect(()=>{
      const sync = ()=>{
        const next = StrokiProvider.readTrack(player);
        setTrack(prev=> prev?.key===next?.key && prev?.title===next?.title && prev?.cover===next?.cover && prev?.artist===next?.artist && prev?.duration===next?.duration ? prev : next);
      };
      sync();
      player.addEventListener("songchange",sync);
      const poll=setInterval(sync,1000);
      return ()=>{player.removeEventListener("songchange",sync);clearInterval(poll);};
    },[]);
    useLayoutEffect(()=>{
      const node=root.current;
      if(side){node.style.height="100%";return;}
      const host=node.closest(".main-view-container__scroll-node, main, [role=main]");
      const resize=()=>{
        const bottom=host?.getBoundingClientRect().bottom || window.innerHeight-96;
        const available = Math.min(window.innerHeight,bottom)-node.getBoundingClientRect().top;
        if(available>0)node.style.height=Math.max(280,Math.floor(available)-1)+"px";
      };
      resize();
      const observer=new ResizeObserver(resize);
      if(host)observer.observe(host);
      window.addEventListener("resize",resize);
      return ()=>{observer.disconnect();window.removeEventListener("resize",resize);};
    },[side]);
    return h("section",{className:"stroki",ref:root,"aria-label":"Строки"},
      track ? h(Track,{key:track.key,track}) : h(Center,{title:"Включите трек",message:"Здесь появится текст песни. Для подкастов и рекламы поиск отключён."},side && h("div",{className:"stk-head"},h(PanelControls))));
  }
  return buildStrokiDock(R,App,Dock);
})();

function render() {
  return Spicetify.React.createElement(StrokiUI);
}
