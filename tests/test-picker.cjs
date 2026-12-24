const assert=require("node:assert/strict"),{chromium}=require("playwright-core"),path=require("path");
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true});
 try{
 const page=await browser.newPage({viewport:{width:900,height:700}});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route("https://xpui.app.spotify.com/stroki-test",r=>r.fulfill({contentType:"text/html",body:'<main style="height:100vh"><div id="root"></div></main>'}));
 await page.route("https://lrclib.net/api/**",r=>r.fulfill({status:404,contentType:"application/json",body:"null"}));
 await page.goto("https://xpui.app.spotify.com/stroki-test");
 for(const n of ["react/umd/react.production.min.js","react-dom/umd/react-dom.production.min.js"])await page.addScriptTag({path:path.resolve(__dirname,"..","node_modules",n)});
 await page.addStyleTag({path:"dist/stroki/style.css"});
 await page.evaluate(()=>{window.pos=1000;window.Spicetify={React,ReactDOM,Platform:{History:{push:()=>{}}},Player:{data:{item:{uri:"spotify:track:manualfixture",name:"Проверка строк",artists:[{name:"Исполнитель"}],album:{name:"test"},duration_ms:183307}},getProgress:()=>pos,isPlaying:()=>false,seek:m=>pos=m,addEventListener:(_,fn)=>window.changeTrack=fn,removeEventListener:()=>{}},showNotification:()=>{}};});

   let local=0;
   page.on("request",r=>{if(r.url().includes("127.0.0.1"))local++});
   await page.route("https://music.xianqiao.wang/neteaseapiv2/**",r=>r.fulfill({
     headers:{"Access-Control-Allow-Origin":"*"},json:r.request().url().includes("search?")
       ?{result:{songs:[{id:123,name:"Проверка строк",artists:[{name:"Исполнитель"}],duration:183307}]}}
       :{lrc:{lyric:"Обычный текст\nСтрока вторая"}}
   }));
   await page.addScriptTag({path:"dist/stroki/index.js"});
   await page.evaluate(()=>ReactDOM.createRoot(document.querySelector("#root")).render(render()));
   await page.getByText("Строка вторая").waitFor({timeout:4500});
   assert.deepEqual(await page.locator(".stk-option").allTextContents(),["Авто","LRCLIB","NetEase"]);
   assert.equal(await page.locator(".stk-sync").count(),0);
   const demo=[
     "[00:11] Утро в окнах напротив",
     "[00:15] Трамвай огибает сквер",
     "[00:19] До лета одна остановка",
     "[00:23] А мы проезжаем две",
     "[00:27] Ты рисуешь на стекле",
     "[00:31] Море там, где был проспект",
     "[00:36] Мы выходим у реки",
     "[00:40] Солнце катится по крышам",
     "[00:44] Город медленно плывёт",
     "[00:48] И трамвая больше не слышно"
   ].join("\n");
   await page.route("https://lrclib.net/api/**",r=>r.fulfill({
     headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"*"},
     json:{trackName:"До лета",artistName:"Демо",duration:183,syncedLyrics:demo}
   }));
   await page.evaluate(()=>{
     document.body.style.margin="0";
     const item=Spicetify.Player.data.item;
     item.name="До лета";item.artists=[{name:"Демо"}];item.uri="spotify:track:second";
     window.pos=32000;changeTrack();
   });
   await page.locator(".stk-current").waitFor({timeout:4000});
   assert.match(await page.locator(".stk-current").textContent(),/Море/);
   if(process.argv.includes("--preview")){
     await page.waitForTimeout(900);
     await page.locator(".stroki").screenshot({path:"preview.png"});
   }
   await page.getByRole("button",{name:"Редактор текста"}).click();
   await page.locator("textarea").fill("Первая строка\nВторая строка");
   await page.getByRole("button",{name:"Сохранить текст"}).click();
   await page.getByText("Вторая строка",{exact:true}).waitFor({timeout:2000});
   assert.equal(local,0);
   assert.deepEqual(errors,[]);
   console.log("Standalone lookup without localhost OK");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
