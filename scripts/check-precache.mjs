import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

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
const images=runInNewContext(read("src/exercises.js")+"\n"+read("src/exercise-guides.js")+`
  JSON.stringify({
    exercises:EXERCISE_CATALOG.map(({id,photo,illustration})=>({id,photo,illustration})),
    guides:Object.keys(exerciseGuides).map(key=>[key,exerciseGuidePath(key)])
  })`);
const {exercises,guides}=JSON.parse(images);
const guideImages=new Map(guides);
for (const {id,photo,illustration} of exercises) assert(photo || illustration || guideImages.has(id),"Missing exercise picture for "+id);
for (const [id] of guides) assert(exercises.some(item=>item.id===id),"Unknown exercise guide "+id);
const exerciseAssets=[...exercises.flatMap(item=>item.photo ? [item.photo] : []),...guideImages.values()];
const manifest=JSON.parse(read("manifest.webmanifest"));
const appleIcon=html.match(/rel="apple-touch-icon" href="([^"]+)"/)?.[1];
const required=["./","index.html","manifest.webmanifest",appleIcon,...htmlScripts,...stylesheet,...cssImages,...exerciseAssets,
  ...manifest.icons.map(icon=>icon.src)];
for (const file of required) assert(files.includes(file),"Offline asset missing from precache: "+file);
console.log("Precache verified for "+required.length+" app assets.");
