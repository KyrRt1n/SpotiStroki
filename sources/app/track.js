// Returns a component bound to Spicetify's React instance.
function buildSourcePicker(R, Viewer, read, write) {
  const {createElement:h,useState,useEffect,useMemo} = R;
  const {label,choose} = StrokiSelection;
  const sources=StrokiSelection.sources;
  const names = ["Авто", ...sources];
  function initialChoice(key,custom) {
    const saved=read(key,"provider");
    if(custom && (!saved || saved==="Мой текст"))return "Мой текст";
    return names.includes(saved) ? saved : "Авто";
  }
  return function Track({track}) {
    const {key} = track;
    const [custom,setCustom]=useState(()=>read(key,"lrc"));
    const [choice,setChoice]=useState(()=>initialChoice(key,custom));
    const [notice,setNotice]=useState(null);
    const [batch,setBatch]=useState(null);
    const [revision,reload]=useState(0);
    const local=choice==="Мой текст" && !!custom;
    const [enabled,setEnabled]=useState(!local);
    useEffect(()=>{
      if(!enabled)return;
      const ctrl=new AbortController();
      const {signal}=ctrl;
      const timer=setTimeout(async()=>{
        const attempts={};
        const items=[];
        const [library,extra]=await Promise.allSettled([
          StrokiProvider.lookup(track,signal),StrokiExtra.lookup(track,signal)
        ]);
        if(signal.aborted)return;
        const libraryItem=library.value;
        if(libraryItem?.lines.length||libraryItem?.plain||libraryItem?.instrumental)
          items.push({...libraryItem,source:"LRCLIB"});
        else attempts.LRCLIB=library.reason?.message||"not_found";
        if(extra.value)items.push(extra.value);
        else attempts.NetEase="not_found";
        if(!signal.aborted)setBatch({items,attempts});
      },150);
      return ()=>{clearTimeout(timer);ctrl.abort();};
    },[key,enabled,revision]);
    const localLines=useMemo(()=>StrokiProvider.parseLrc(custom),[custom]);
    const data=useMemo(()=>local?{source:"Мой текст",lines:localLines,plain:localLines.length?"":custom}:
      batch ? choose(batch.items,choice) || {source:"",lines:[],plain:""} : null,[batch,choice,custom,local]);
    function select(name) {
      setNotice(null);
      if(!local && name===choice)return;
      if(!write(key,"provider",name))return;
      if(name!=="Мой текст")setEnabled(true);
      setChoice(name);
    }
    function retry(){
      setNotice(null);
      StrokiProvider.clearCache(key);
      setBatch(null);
      reload(v=>v+1);
    }
    function save(raw) {
      if(!write(key,"lrc",raw))return false;
      setCustom(raw);
      write(key,"provider","Мой текст");
      setChoice("Мой текст");
      write(key,"offset",0);
      return true;
    }
    function picker() {
      const options=custom?[...names,"Мой текст"]:names;
      const missing=!local && batch && choice!=="Авто" && data?.source!==choice;
      return h("div",{className:"stk-pick-wrap"},
        h("div",{className:"stk-picker",role:"group","aria-label":"Источник текста"},
          options.map(name=>{
            const item=batch?.items.find(i=>i.source===name);
            const unavailable=batch && sources.includes(name) && (!item || (item.instrumental && data?.source!==name));
            const reason=batch?.attempts[name];
            const hint=reason==="HTTP 403"?"сайт отклонил запрос (403)":
              reason==="timeout"?"время ожидания истекло":
              reason && reason!=="not_found" && reason!=="error"?reason:"текст не найден";
            const description=name==="Авто"?"Сравнить полноту и разбивку строк":unavailable?hint:
              item?.instrumental?"Инструментальный трек":item?StrokiSelection.rowTexts(item.plain||item.lines.map(r=>r.text).join("\n")).length+" строк":label(name);
            return h("button",{key:name,type:"button",className:"stk-option"+(unavailable?" stk-unavailable":""),
              title:label(name)+" · "+description,"aria-pressed":choice===name,
              "aria-expanded":unavailable?notice?.name===name:undefined,
              onClick:()=>unavailable?setNotice(prev=>prev?.name===name?null:{name,hint}):select(name)},label(name));
          })),
        notice && h("div",{className:"stk-issue"},
          h("div",{role:"status"},label(notice.name)+" · "+notice.hint+". ",
            data?.source && "Текст из источника «"+label(data.source)+"». "),
          h("button",{onClick:retry},"Повторить поиск"),
          h("button",{onClick:()=>setNotice(null)},"Закрыть")),
        !notice && missing && h("div",{className:"stk-missing",role:"status"},
          label(choice)+" недоступен. "+(data.source?"Временно выбран "+label(data.source)+".":"Обновите поиск.")));
    }
    return h(Viewer,{key:(data?.source||"waiting")+":"+revision,track,custom,local,data,
      save,retry,picker});
  };
}
