import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const read=file=>readFileSync(resolve(root,file),"utf8");
const worker=read("sw.js");
const shell=worker.match(/const shell = \[([\s\S]*?)\];/)?.[1];
assert(shell,"The service worker must declare a precache list.");
const files=[...shell.matchAll(/"([^"]+)"/g)].map(match=>match[1]);
assert.equal(new Set(files).size,files.length,"Duplicate precache entries");
for (const file of files) assert(existsSync(resolve(root,file)),"Missing cached file "+file);
const html=read("index.html");
const stylesheet=[...html.matchAll(/href="([^"]+\.css)"/g)].map(match=>match[1]);
const htmlScripts=[...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(match=>match[1]);
const modules=readdirSync(resolve(root,"src")).filter(file=>file.endsWith(".js")).map(file=>"src/"+file);
assert.deepEqual([...htmlScripts].sort(),modules.sort(),"Every source module must be loaded once in index.html.");
const cssImages=stylesheet.flatMap(file=>[...read(file).matchAll(/url\("\.\.\/([^"]+)"\)/g)].map(match=>match[1]));
const exercises=[...read("src/exercises.js").matchAll(/"photo":\s*"([^"]+)"/g)].map(match=>match[1]);
const manifest=JSON.parse(read("manifest.webmanifest"));
const appleIcon=html.match(/rel="apple-touch-icon" href="([^"]+)"/)?.[1];
const required=["./","index.html","manifest.webmanifest",appleIcon,...htmlScripts,...stylesheet,...cssImages,...exercises,
  ...manifest.icons.map(icon=>icon.src)];
for (const file of required) assert(files.includes(file),"Offline asset missing from precache: "+file);
console.log("Precache verified for "+required.length+" app assets.");
