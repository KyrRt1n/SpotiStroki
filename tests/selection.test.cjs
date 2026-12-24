const test=require("node:test"), assert=require("node:assert/strict");
const fs=require("node:fs");
const {choose}=new Function(fs.readFileSync("sources/app/selection.js","utf8")+"\nreturn StrokiSelection;")();
const text="Номер один\nВторая строка\nНомер три\nЧетвёртая строка\nПятая строка";
const make=(source,plain=text)=>({source,plain,lines:[]});
test("priority for equivalent versions and explicit preference",()=>{
  const list=["NetEase","LRCLIB"].map(s=>make(s));
  assert.equal(choose(list,"NetEase").source,"NetEase");
  for(const name of ["LRCLIB","NetEase"]){
    assert.equal(choose(list).source,name);
    list.pop();
  }
});
test("structure, completeness and boilerplate matter",()=>{
  assert.equal(choose([make("NetEase","Номер один"),make("LRCLIB",text)]).source,"LRCLIB");
  assert.equal(choose([make("NetEase",text+"\nYou might also like"),make("LRCLIB")]).source,"LRCLIB");
  assert.equal(choose([make("LRCLIB"),make("NetEase","[Куплет]\n\n"+text)]).source,"NetEase");
});
test("borrow times only for identical ordered lines, retain original formatting",()=>{
  const t=make("NetEase","[Куплет]\n\n"+text);
  const other={...make("LRCLIB"),lines:text.split("\n").map((text,i)=>({text,time:i*1000}))};
  const result=choose([other,t]);
  assert.equal(result.plain,t.plain);
  assert.equal(result.lines.length,5);
  assert.equal(result.timingSource,"LRCLIB");
  other.lines.reverse();
  assert.equal(choose([other,t]).lines.length,0);
  assert.equal(choose([make("LRCLIB","одна строка"),t],"LRCLIB").plain,"одна строка");
});
