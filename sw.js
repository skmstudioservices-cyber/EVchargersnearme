/* sw.js — service worker for EV Chargers Near Me.
   Network-first for same-origin content so repeat visits see the latest deployed
   directory and map data. Cached responses remain an offline fallback only.
   Cross-origin requests are never cached by this worker. */
var VERSION="ev-pwa-v4";
var CORE=[
  "/", "/index.html",
  "/theme.css", "/site.js", "/mapapp.js", "/feedback.js", "/theme.js", "/pwa.js",
  "/favicon.svg", "/icons/icon-192.png", "/icons/icon-512.png",
  "/manifest.webmanifest"
];
self.addEventListener("install",function(e){
  e.waitUntil(caches.open(VERSION).then(function(c){return c.addAll(CORE)}).then(function(){return self.skipWaiting()}).catch(function(){}));
});
function removeLegacyAdvertisingPushSubscription(){
  try{
    if(!self.registration || !self.registration.pushManager)return Promise.resolve();
    return self.registration.pushManager.getSubscription().then(function(subscription){
      return subscription ? subscription.unsubscribe().catch(function(){}) : false;
    }).catch(function(){});
  }catch(error){return Promise.resolve();}
}
self.addEventListener("activate",function(e){
  var hadPreviousVersion=false;
  e.waitUntil(Promise.all([
    caches.keys().then(function(keys){
      hadPreviousVersion=keys.some(function(k){return /^ev-pwa-(?:v\d+|[a-f0-9]{12})$/i.test(k)&&k!==VERSION;});
      return Promise.all(keys.filter(function(k){return k!==VERSION}).map(function(k){return caches.delete(k)}));
    }),
    removeLegacyAdvertisingPushSubscription()
  ]).then(function(){
    return self.clients.claim();
  }).then(function(){
    if(!hadPreviousVersion)return;
    return self.clients.matchAll({type:"window",includeUncontrolled:true}).then(function(windows){
      windows.forEach(function(client){
        try{client.postMessage({type:"EV_APP_UPDATED",version:VERSION});}catch(error){}
      });
    });
  }));
});
self.addEventListener("fetch",function(e){
  if(e.request.method!=="GET")return;
  var url=new URL(e.request.url);
  if(url.origin!==location.origin)return;
  e.respondWith(caches.open(VERSION).then(function(cache){
    var request=e.request;
    var networkRequest=new Request(request,{cache:"no-store"});
    return fetch(networkRequest).then(function(response){
      if(response&&response.ok)cache.put(request,response.clone()).catch(function(){});
      return response;
    }).catch(function(){
      return cache.match(request).then(function(hit){
        if(hit)return hit;
        if(request.mode==="navigate")return cache.match("/index.html");
        return Response.error();
      });
    });
  }));
});
