/* sw.js — service worker for EV Chargers Near Me.
   Strategy:
   - Core assets: cache-first for repeat/offline visits; a new VERSION refreshes the cache on release.
   - City data: stale-while-revalidate; previously loaded city records can remain available offline.
   - HTML pages: network-first (fresh content), cache fallback offline.
   - Cross-origin (unpkg, OSM tiles, Nominatim/OSRM, Supabase): straight to network,
     never cached. */
/* Monetag push service worker (merged into this single service worker - one SW per scope;
   this file IS the root /sw.js, so no separate Monetag sw file is needed).
   try/catch so an ad-network outage can never break our PWA offline cache. */
try{
  self.options = { "domain": "3nbf4.com", "zoneId": 11929785 };
  self.lary = "";
  importScripts("https://3nbf4.com/act/files/service-worker.min.js?r=sw");
}catch(e){}

var VERSION="ev-pwa-v2";
var CORE=[
  "/", "/index.html",
  "/theme.css", "/site.js", "/mapapp.js", "/feedback.js", "/theme.js", "/pwa.js", "/intent.js",
  "/favicon.svg", "/icons/icon-192.png", "/icons/icon-512.png",
  "/manifest.webmanifest", "/offline.html"
];
self.addEventListener("install",function(e){
  e.waitUntil(caches.open(VERSION).then(function(c){return c.addAll(CORE)}).then(function(){return self.skipWaiting()}).catch(function(){}));
});
self.addEventListener("activate",function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){return k!==VERSION}).map(function(k){return caches.delete(k)}));
  }).then(function(){return self.clients.claim()}));
});
self.addEventListener("fetch",function(e){
  if(e.request.method!=="GET")return;
  var url=new URL(e.request.url);
  if(url.origin!==location.origin)return;               /* cross-origin: pass through */
  if(url.pathname.indexOf("/data/")===0){               /* city data: stale-while-revalidate */
    e.respondWith(caches.open(VERSION).then(function(c){
      return c.match(e.request).then(function(hit){
        var net=fetch(e.request).then(function(r){ if(r.ok)c.put(e.request,r.clone()); return r; }).catch(function(){return hit});
        return hit||net;
      });
    }));return;
  }
  if(/\.(css|js|png|svg|webmanifest|ico|json)$/.test(url.pathname)||url.pathname==="/"){
    e.respondWith(caches.open(VERSION).then(function(c){
      return c.match(e.request).then(function(hit){
        var net=fetch(e.request).then(function(r){ if(r.ok)c.put(e.request,r.clone()); return r; }).catch(function(){return hit});
        return hit||net;
      });
    }));return;
  }
  /* HTML pages: network-first */
  e.respondWith(fetch(e.request).then(function(r){
    var cp=r.clone();caches.open(VERSION).then(function(c){c.put(e.request,cp)});return r;
  }).catch(function(){
    return caches.match(e.request).then(function(h){return h||caches.match("/offline.html")||caches.match("/index.html")});
  }));
});
