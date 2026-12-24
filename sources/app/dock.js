// One React root owns the player subscription, editor draft and analysis session.
// Only its container changes parents when the Spotify route goes away.
function buildStrokiDock(R,App,Dock) {
  const h=R.createElement;
  let owner=null;
  function create(dom,history) {
    const host=document.createElement("div");
    const root=dom.createRoot(host);
    let slot=null,side=false,compact=false,disposed=false;
    function paint() {
      host.className="stroki-host"+(side?" stroki-side":"")+(compact?" stroki-compact":"");
      root.render(h(Dock.Provider,{value:{side,compact,toggle,resize,close}},h(App,{side})));
    }
    function resize() {
      if(!side || disposed)return;
      compact=!compact;
      paint();
    }
    function close() {
      if(disposed)return;
      disposed=true;
      owner=null;
      host.remove();
      root.unmount();
      if(slot?.isConnected)history.push("/");
    }
    function toggle() {
      if(side) {
        if(slot?.isConnected)attach(slot);
        else history.push("/stroki");
        return;
      }
      const grid=document.querySelector(".Root__top-container");
      if(!grid) {
        Spicetify.showNotification("Не удалось найти правую панель Spotify",true);
        return;
      }
      side=true;
      grid.append(host);
      paint();
      if(history.index>0 && history.goBack)history.goBack();
      else history.push("/");
    }
    function attach(node) {
      slot=node;
      side=false;
      compact=false;
      node.append(host);
      paint();
    }
    function detach(node) {
      if(slot!==node)return;
      slot=null;
      // A synchronous route remount (including React StrictMode) keeps this root.
      queueMicrotask(()=>{if(!side && !slot)close();});
    }
    return {attach,detach};
  }
  return function StrokiRoute(){
    const slot=R.useRef(null);
    const dom=Spicetify.ReactDOM,history=Spicetify.Platform?.History;
    const supported=!!(dom?.createRoot && history?.push);
    R.useLayoutEffect(()=>{
      if(!supported)return;
      const node=slot.current;
      const view=owner ||= create(dom,history);
      view.attach(node);
      return ()=>view.detach(node);
    },[supported]);
    return supported?h("div",{ref:slot,className:"stroki-slot"}):h(App);
  };
}
