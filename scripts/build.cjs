"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { Script } = require("node:vm");
const app = path.join(__dirname, "../sources/app");
const dest = path.join(__dirname,"../dist/stroki");
const read = name => fs.readFileSync(path.join(app, name), "utf8").replace(/\r\n/g, "\n");
const js = "// SpotiStroki v1.5.0 | Spicetify Custom App\n" +
  ["provider.js","extra.js","selection.js","track.js","editor.js","dock.js","ui.js"].map(read).join("\n");
const manifest = read("manifest.json");
const css = ["ui.css","editor.css"].map(read).join("\n");
new Script(js, { filename: "index.js" });
if (!JSON.parse(manifest).name || !css.trim() || !js.includes("function render()"))
  throw Error("Incomplete app");
fs.mkdirSync(dest, { recursive: true });
for (const [name,content] of Object.entries({"index.js":js, "style.css":css, "manifest.json":manifest}))
  fs.writeFileSync(path.join(dest,name),content);
console.log("Built",dest);
