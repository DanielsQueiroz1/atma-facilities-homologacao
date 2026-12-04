const CACHE='atma-offline-v146b3';
const FILES=['./offline.html','./offline.js','./offline-checklist.js','./offline-preventive.js','./offline-photos.js'];
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(FILES);await self.skipWaiting();})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('atma-offline-')&&k!==CACHE)await caches.delete(k);await self.clients.claim();})()));
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==self.location.origin)return;const allowed=FILES.some(f=>new URL(f,self.registration.scope).href===u.href);if(allowed){e.respondWith(fetch(r).catch(()=>caches.open(CACHE).then(c=>c.match(r))));return;}if(r.mode==='navigate')e.respondWith(fetch(r).catch(()=>caches.open(CACHE).then(c=>c.match('./offline.html'))));});
