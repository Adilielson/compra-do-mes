/* Compra do Mês: aplicativo autocontido com cache offline. */
const CACHE='compra-do-mes-red-design-v7';
const SHELL=['/','/index.html','/manifest.webmanifest','/icon.svg','/icon-192.png','/design-system.css'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin)return;
  if(event.request.mode==='navigate'){
    event.respondWith(fetch(event.request).then(response=>{
      if(response.ok){const clone=response.clone();caches.open(CACHE).then(cache=>cache.put('/index.html',clone)).catch(()=>{});}
      return response;
    }).catch(()=>caches.match('/index.html')));
    return;
  }
  event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request)));
});
/* Web Push: ao tocar, abre diretamente a revisão da despensa. */
self.addEventListener('push',event=>{
 let message={title:'🏠 Compra do Mês',body:'Confira sua despensa para manter suas receitas em dia.',url:'/?assistente=1'};
 try{if(event.data)Object.assign(message,event.data.json())}catch{}
 event.waitUntil(self.registration.showNotification(String(message.title).slice(0,90),{
  body:String(message.body||'').slice(0,200),
  icon:'/icon.svg',badge:'/icon.svg',tag:message.tag||'revisar-despensa',
  data:{url:'/?assistente=1'}
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const url=new URL('/?assistente=1',self.registration.scope).href;
  const clientsList=await clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of clientsList){
   if(new URL(client.url).origin===new URL(url).origin){
     try{await client.navigate(url);await client.focus();return}catch{}
   }
  }
  await clients.openWindow(url);
 })());
});