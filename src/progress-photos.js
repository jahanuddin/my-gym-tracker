"use strict";

const progressPhotoLimit=30;
let photoDatabase;
let galleryURLs=[];
let savingPhoto=false;
function getPhotoDatabase() {
  if (!globalThis.indexedDB) return Promise.reject(new Error("Storage unavailable"));
  photoDatabase ??= new Promise((resolve,reject)=>{
    const request=indexedDB.open("gym-tracker-progress-photos",1);
    request.onupgradeneeded=()=>request.result.createObjectStore("photos",{keyPath:"id"});
    request.onsuccess=()=>{
      const db=request.result;
      db.onversionchange=()=>{db.close();photoDatabase=null;};
      resolve(db);
    };
    request.onerror=()=>reject(request.error);
  }).catch(error=>{photoDatabase=null;throw error;});
  return photoDatabase;
}
async function photoTransaction(mode, task) {
  const db=await getPhotoDatabase();
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction("photos",mode);
    const request=task(transaction.objectStore("photos"));
    transaction.oncomplete=()=>resolve(request.result);
    transaction.onabort=()=>reject(transaction.error);
  });
}
async function supportedPhotoSignature(file) {
  const header=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const starts=(bytes,position=0)=>bytes.every((byte,index)=>header[position+index]===byte);
  if (file.type==="image/jpeg") return starts([0xff,0xd8,0xff]);
  if (file.type==="image/png") return starts([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
  return starts([0x52,0x49,0x46,0x46]) && starts([0x57,0x45,0x42,0x50],8);
}
async function privatePhoto(file) {
  const accepted=["image/jpeg","image/png","image/webp"];
  if (!file || !accepted.includes(file.type) || !file.size || file.size>12*1024*1024)
    throw new Error("Choose a JPG, PNG or WebP image under 12 MB.");
  if (!(await supportedPhotoSignature(file))) throw new Error("The file contents do not match the selected image type.");
  const url=URL.createObjectURL(file);
  try {
    const image=new Image();
    image.src=url;
    await image.decode().catch(()=>{throw new Error("Could not decode this image.");});
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth*image.naturalHeight>50_000_000)
      throw new Error("Choose an image under 50 megapixels.");
    const ratio=Math.min(1,1280/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const ctx=canvas.getContext("2d",{alpha:false});
    if (!ctx) throw new Error("Could not prepare this image.");
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",0.8));
    if (!jpeg || jpeg.type!=="image/jpeg" || jpeg.size>1024*1024)
      throw new Error("Choose a smaller photo.");
    return jpeg;
  } finally {URL.revokeObjectURL(url);}
}
function progressPhotos() {
  return heading("Progress photos","Keep a private photo timeline on this device.")+
    `<form class="panel" id="progress-photo-form"><h2>Add a photo</h2>
      <div class="fields"><label>Photo date<input type="date" name="date" max="${localDay()}" value="${localDay()}" required></label>
      <label>Choose a photo<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required></label></div>
      <p class="muted">Photos are saved as JPEGs in this browser. Download copies from the gallery for your own backup. Up to ${progressPhotoLimit} photos.</p>
      <button class="primary">Save on this device</button></form>
    <section class="panel"><h2>Your photos</h2><div id="progress-photo-gallery" aria-live="polite"><p class="muted">Loading photos…</p></div></section>`;
}
function releasePhotoURLs() {
  for (const url of galleryURLs) URL.revokeObjectURL(url);
  galleryURLs=[];
}
async function showPhotoGallery() {
  const gallery=$("progress-photo-gallery");
  if (!gallery) return;
  try {
    const photos=await photoTransaction("readonly",store=>store.getAll(null,progressPhotoLimit));
    if (!gallery.isConnected) return;
    releasePhotoURLs();
    photos.sort((a,b)=>b.date.localeCompare(a.date) || b.created-a.created);
    gallery.innerHTML=photos.length ? `<div class="photo-grid">${photos.map(photo=>{
      const url=URL.createObjectURL(new Blob([photo.bytes],{type:"image/jpeg"}));
      galleryURLs.push(url);
      const label=when(dateAtNoon(photo.date));
      return `<figure><img src="${url}" alt="Progress photo from ${esc(label)}" loading="lazy"><figcaption>${esc(label)}</figcaption>
        <div class="row"><a href="${url}" download="gym-progress-${esc(photo.date)}.jpg">Download photo</a>
        ${button("photo-delete","Delete photo",idAttr(photo.id)+' class="danger"')}</div></figure>`;
    }).join("")}</div>` : empty("Your saved photos will appear here.");
  } catch {
    if (gallery.isConnected) gallery.textContent="Photo storage is unavailable in this browser.";
  }
}
async function saveProgressPhoto(form) {
  if (savingPhoto) return;
  const data=new FormData(form), date=data.get("date");
  if (!day(date) || date>localDay()) return notify("Choose today or an earlier date.");
  savingPhoto=true;
  const submit=form.querySelector("button");
  submit.disabled=true;
  try {
    const image=await privatePhoto(data.get("photo"));
    const bytes=await image.arrayBuffer();
    const db=await getPhotoDatabase();
    const saved=await new Promise((resolve,reject)=>{
      const transaction=db.transaction("photos","readwrite");
      const store=transaction.objectStore("photos");
      const count=store.count();
      let added=false;
      count.onsuccess=()=>{
        if (count.result>=progressPhotoLimit) return;
        store.add({id:uid(),date,bytes,created:Date.now()});
        added=true;
      };
      transaction.oncomplete=()=>resolve(added);
      transaction.onabort=()=>reject(new Error("The browser could not save the photo."));
    });
    if (!saved) return notify("Download or delete a photo before adding another.");
    form.reset();
    notify("Progress photo saved on this device.");
    showPhotoGallery();
  } catch (error) {notify(error.message || "Could not open this photo.");}
  finally {savingPhoto=false;submit.disabled=false;}
}
async function deleteProgressPhoto(key) {
  if (!confirm("Permanently delete this progress photo from this device?")) return;
  try {
    await photoTransaction("readwrite",store=>store.delete(key));
    notify("Progress photo deleted.");
    showPhotoGallery();
  } catch {notify("The browser could not delete this photo.");}
}
