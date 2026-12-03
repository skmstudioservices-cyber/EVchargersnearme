/* mapapp.js — unified map for SKM "near me" sites.
   All-city data · numbered clusters · rich popups · place/pincode/DIGIPIN search
   · origin-based on-page routing (place / DIGIPIN / lat,lon / pincode / my location).
   Runs on home+city pages (window.CFG) and keyword-page embeds (window.KWMAP_CFG). */
(function(){
"use strict";
var C = window.CFG;
var EMBED = false;
if (!C) { C = window.KWMAP_CFG; EMBED = true; if (!C) return; }
var ac = C.ac || "#0d9488";
var mapEl = EMBED ? document.getElementById("kwmap") : document.getElementById("map");
if (!mapEl) return;

/* ===== BLOCK:JS-CLUSTER-CSS ===== */
if (!document.getElementById("mc-css")) {
  [["mc-css","https://cdnjs.cloudflare.com/ajax/libs/leaflet.markercluster/1.5.3/MarkerCluster.css"],
   ["mc-css2","https://cdnjs.cloudflare.com/ajax/libs/leaflet.markercluster/1.5.3/MarkerCluster.Default.css"]]
  .forEach(function(p){
    var l=document.createElement("link"); l.id=p[0]; l.rel="stylesheet"; l.href=p[1];
    document.head.appendChild(l);
  });
}

/* ===== BLOCK:JS-DIGIPIN ===== */
var GRID=[["F","C","9","8"],["J","3","2","7"],["K","4","5","6"],["L","M","P","T"]];
var B={minLat:2.5,maxLat:38.5,minLon:63.5,maxLon:99.5};
function getDigiPin(lat,lon){
  if(lat<B.minLat||lat>B.maxLat||lon<B.minLon||lon>B.maxLon)return null;
  var mnLt=B.minLat,mxLt=B.maxLat,mnLn=B.minLon,mxLn=B.maxLon,pin="";
  for(var i=0;i<10;i++){
    var ld=(mxLt-mnLt)/4,nd=(mxLn-mnLn)/4;
    var row=3-Math.floor((lat-mnLt)/ld),col=Math.floor((lon-mnLn)/nd);
    row=Math.max(0,Math.min(row,3));col=Math.max(0,Math.min(col,3));
    pin+=GRID[row][col];
    mxLt=mnLt+ld*(4-row);mnLt=mnLt+ld*(3-row);mnLn=mnLn+nd*col;mxLn=mnLn+nd*(col+1);
  }
  return pin.toUpperCase();
}
function fromDigiPin(pin){
  pin=(pin||"").toUpperCase().replace(/[^FC98J327K456LMPT]/g,"");
  if(pin.length!==10)return null;
  var mnLt=B.minLat,mxLt=B.maxLat,mnLn=B.minLon,mxLn=B.maxLon;
  for(var i=0;i<10;i++){
    var ld=(mxLt-mnLt)/4,nd=(mxLn-mnLn)/4,r=-1,c=-1;
    for(var y=0;y<4;y++)for(var x=0;x<4;x++)if(GRID[y][x]===pin[i]){r=y;c=x;}
    if(r<0)return null;
    mxLt=mnLt+ld*(4-r);mnLt=mnLt+ld*(3-r);mnLn=mnLn+nd*c;mxLn=mnLn+nd*(c+1);
  }
  return {lat:+((mnLt+mxLt)/2).toFixed(6),lon:+((mnLn+mxLn)/2).toFixed(6)};
}

/* ===== BLOCK:JS-STATE ===== */
var L_=window.L,map,cluster=null,routeL=null,all=[],flts={},q="",dest=null;
var searchMk=null,routeinfo=null,resultsEl=null,geoTimer=null,markerByKey=Object.create(null);
function powerKw(p){
  var raw=p.maxpower||p.max_power||p["output:power"]||p["charging_station:output"]||"";
  var match=String(raw).match(/[0-9]+(?:\\.[0-9]+)?/);
  return match?Number(match[0]):0;
}
var TF={
  ccs:function(p){return !!(p["socket:type2_combo"]&&p["socket:type2_combo"]!=="no");},
  t2:function(p){return !!(p["socket:type2"]&&p["socket:type2"]!=="no");},
  chad:function(p){return !!(p["socket:chademo"]&&p["socket:chademo"]!=="no");},
  power60:function(p){return powerKw(p)>=60;},
  power120:function(p){return powerKw(p)>=120;}
};
function featureKey(f){
  var p=f.properties||{},xy=f.geometry&&f.geometry.coordinates||[];
  return String(f.id||(p.osm_type&&p.osm_id?p.osm_type+"/"+p.osm_id:((f._city||p._city||"")+":"+xy[1]+","+xy[0])));
}
var count=document.getElementById(EMBED?"kwcount":"count");
var toastEl=document.getElementById("toast");
function toast(m){
  if(!toastEl){if(count)count.textContent=m;return;}
  toastEl.textContent=m;toastEl.classList.add("show");
  setTimeout(function(){toastEl.classList.remove("show");},2000);
}
window.copyT=function(t){if(navigator.clipboard)navigator.clipboard.writeText(t).then(function(){toast("Copied \u2713");});};

/* ===== BLOCK:JS-CLUSTER-PLUGIN =====
   Load the leaflet.markercluster JS (only the CSS was loaded before -> L.markerClusterGroup
   was undefined -> pins never rendered). If the plugin fails/blocked, mkCluster() falls back
   to a plain layerGroup, so the map ALWAYS shows pins. */
function mcReady(){return !!(window.L&&window.L.markerClusterGroup);}
if(!mcReady()){
  (function(){
    var s=document.createElement("script");
    s.src="https://cdnjs.cloudflare.com/ajax/libs/leaflet.markercluster/1.5.3/leaflet.markercluster.min.js";
    s.async=true;
    s.onload=function(){try{if(typeof render==="function"&&all.length)render();}catch(e){}};
    document.head.appendChild(s);
  })();
}

/* ===== BLOCK:JS-MAP-INIT ===== */
map=L_.map(mapEl);
if(C.startCity&&C.cities[C.startCity])map.setView([C.cities[C.startCity].lat,C.cities[C.startCity].lon],11);
else if(EMBED){var dk=C.def||Object.keys(C.cities)[0];map.setView([C.cities[dk].lat,C.cities[dk].lon],11);}
else map.setView([20,55],2); /* Global pilot map centred over the main India/Europe coverage corridor; search reaches every country. */
/* ===== BLOCK:JS-MAP-THEME =====
   Real dark basemap (CartoDB dark) instead of an invert filter, plus an INDEPENDENT
   map light/dark control (site theme and map theme are separate). */
var TILES={
  light:{url:"https://tile.openstreetmap.org/{z}/{x}/{y}.png",max:19,
         attr:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'},
  dark:{url:"https://tile.openstreetmap.org/{z}/{x}/{y}.png",max:19,
        attr:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}
};
var tileL=null,mapThemeBtn=null;
function siteThemeNow(){
  var t=document.documentElement.getAttribute("data-theme")||"auto";
  if(t==="auto"){try{return matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}catch(e){return "light"}}
  return t;
}
function mapThemePref(){try{var v=localStorage.getItem("maptheme");return (v==="light"||v==="dark")?v:"dark"}catch(e){return "dark"}}
function applyMapTheme(){
  var want=mapThemePref();
  var t=TILES.light;                       /* always OSM - no key-gated provider */
  if(tileL)map.removeLayer(tileL);
  tileL=L_.tileLayer(t.url,{maxZoom:t.max,attribution:t.attr}).addTo(map);
  try{map.getContainer().classList.toggle("mapdark",want==="dark");}catch(e){}
  if(mapThemeBtn)mapThemeBtn.textContent=(want==="dark"?"\u2600\ufe0f":"\ud83c\udf19");
}
function cycleMapTheme(){
  var nx=(mapThemePref()==="dark")?"light":"dark";
  try{localStorage.setItem("maptheme",nx)}catch(e){}
  applyMapTheme();
  toast("Map tiles: "+nx);
}
applyMapTheme();
function ICONFN(c){
  var n=c.getChildCount(),s=n<100?"small":(n<1000?"medium":"large");
  return L_.divIcon({html:'<div><span>'+n.toLocaleString("en-IN")+"</span></div>",
    className:"marker-cluster marker-cluster-"+s,iconSize:L_.point(40,40)});
}
function mkCluster(){
  if(!L_.markerClusterGroup)return L_.layerGroup();   /* graceful fallback: pins always render */
  return L_.markerClusterGroup({showCoverageOnHover:false,maxClusterRadius:55,spiderfyOnMaxZoom:true,iconCreateFunction:ICONFN});
}
cluster=mkCluster();

/* ===== BLOCK:JS-DATA-LOAD ===== */
function datasetFreshnessNote(){
  var meta=window.EV_DATASET_META||{};
  var raw=meta.data_updated_at||meta.generated_at||meta.generated||"";
  if(!raw)return " · snapshot date unavailable";
  var stamp=new Date(raw);
  if(!Number.isFinite(stamp.getTime()))return " · snapshot date unavailable";
  var ageDays=Math.max(0,Math.floor((Date.now()-stamp.getTime())/86400000));
  var note=" · snapshot "+stamp.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"});
  if(ageDays>0)note+=" ("+ageDays+"d old)";
  if(meta.refresh_status==="partial"&&Number(meta.stale_city_count||0)>0){
    note+=" · "+Number(meta.stale_city_count)+" areas stale";
  }else if(ageDays>7){
    note+=" · last good";
  }
  return note;
}
function updateLoadStatus(keys){
  var mappedCities={};
  all.forEach(function(f){if(f._city)mappedCities[f._city]=true;});
  if(count){
    count.textContent=all.length.toLocaleString("en-IN")+" mapped · "+
      Object.keys(mappedCities).length+"/"+keys.length+" city areas with data"+datasetFreshnessNote();
  }
  var cc=document.getElementById("citycount");
  if(cc&&C.startCity){
    var cn=0;
    all.forEach(function(f){if(f._city===C.startCity)cn++;});
    cc.textContent=cn.toLocaleString("en-IN");
  }
  render();
}
function loadCityJsonFallback(keys){
  var done=0;
  keys.forEach(function(city){
    fetch("/data/"+city+".json",{headers:{Accept:"application/json"},cache:"no-store"})
      .then(function(r){if(!r.ok)throw new Error("City data request failed: "+city);return r.json();})
      .then(function(g){
        (g.features||[]).forEach(function(f){f._city=city;all.push(f);});
      })
      .catch(function(){})
      .then(function(){
        done++;
        if(done===keys.length)updateLoadStatus(keys);
      });
  });
}
var latestDatasetStamp="";
var lastDatasetCheck=0;
function validCombinedData(g){
  return !!(g&&g.type==="FeatureCollection"&&Array.isArray(g.features));
}
function applyCombinedData(g,keys,silent){
  if(!validCombinedData(g))throw new Error("Combined charger snapshot is invalid");
  var stamp=String(g.generated_at||g.generated||"")+"|"+g.features.length;
  lastDatasetCheck=Date.now();
  if(latestDatasetStamp===stamp)return;
  var changed=!!latestDatasetStamp;
  latestDatasetStamp=stamp;
  all=g.features.map(function(f){
    var p=f.properties||{};
    f._city=p._city||f._city||"";
    return f;
  });
  updateLoadStatus(keys);
  if(changed&&!silent)toast("Charger map data updated");
}
function fetchCombinedData(keys,silent){
  return fetch("/data/global-ev-chargers.geojson",{
    headers:{Accept:"application/geo+json, application/json"},
    cache:"no-store"
  }).then(function(r){
    if(!r.ok)throw new Error("Combined charger snapshot is unavailable");
    return r.json();
  }).then(function(g){applyCombinedData(g,keys,silent);return g;});
}
function loadAll(){
  var keys=Object.keys(C.cities||{});
  fetchCombinedData(keys,true).catch(function(){loadCityJsonFallback(keys);});
}
function refreshMapData(){
  if(EMBED||document.visibilityState==="hidden"||!navigator.onLine)return;
  fetchCombinedData(Object.keys(C.cities||{}),false).catch(function(){});
}
if(!EMBED){
  window.setInterval(refreshMapData,5*60*1000);
  document.addEventListener("visibilitychange",function(){
    if(document.visibilityState==="visible"&&Date.now()-lastDatasetCheck>60000)refreshMapData();
  });
}

/* ===== BLOCK:JS-POPUP ===== */
function esc(s){var d=document.createElement("div");d.textContent=s;return d.innerHTML;}
function pp(f){
  var p=f.properties||{},lat=f.geometry.coordinates[1],lon=f.geometry.coordinates[0];
  var title=p.name||p.operator||p.brand||C.poiname;
  var h='<div class="pp"><b>'+esc(title)+'</b>';
  (C.popup||[]).forEach(function(fld){
    if(!p[fld.k])return;
    var v=esc(p[fld.k]);
    if(fld.b)v=({yes:"\u2705 yes",no:"\u274c no",limited:"\ud83d\udfe1 limited"}[p[fld.k]]||v);
    h+='<div class="row">'+fld.l+": "+v+'</div>';
  });
  if(p.description)h+='<div class="row">\ud83d\udcd3 '+esc(p.description).slice(0,140)+'</div>';
  if(p.source_type==="community_approved")h+='<div class="row">Community-submitted location · moderator approved</div>';
  if(p.community_correction&&p.community_correction.community_report_id){
    var reviewed=p.community_correction.reviewed_at?new Date(p.community_correction.reviewed_at).toLocaleDateString():"";
    h+='<div class="row">Approved community correction'+(reviewed?" · reviewed "+esc(reviewed):"")+'</div>';
  }
  if(C.cities[f._city])h+='<div class="row">\ud83d\udccd <a href="/'+f._city+'/">'+esc(C.cities[f._city].name)+" guide</a></div>";
  var dp=getDigiPin(lat,lon);
  if(dp)h+='<div class="row">\ud83d\uded1 DIGIPIN <b>'+dp+"</b> <span class='cpl' onclick=\"copyT('"+dp+"')\">copy</span></div>";
  h+='<button class="dirb" onclick="MA.routeTo('+lat+','+lon+')">\ud83e\udded Route to this '+esc(C.poiname)+"</button>";
  var placeKey=String(f.id||((p.osm_type&&p.osm_id)?p.osm_type+"/"+p.osm_id:""));
  if(placeKey){
    h+='<section class="ev-observation" data-ev-observation="1" data-place-key="'+esc(placeKey)+'" data-place-name="'+esc(title)+'" data-city="'+esc(f._city||p.city_slug||'')+'">';
    h+='<b>Community observations</b><div class="ev-observation-summary" aria-live="polite">Loading recent reports…</div>';
    h+='<details><summary>Share a quick update</summary><form class="ev-observation-form">';
    h+='<label>What are you updating?<select name="attribute"><option value="charger_status">Charger working</option><option value="availability">Availability</option><option value="access">Access</option><option value="cleanliness">Cleanliness</option><option value="soap">Soap</option><option value="drinking_water">Drinking water</option><option value="restroom">Restroom</option><option value="lighting">Lighting</option><option value="security">Personal safety</option></select></label>';
    h+='<label>Your observation<select name="value"><option value="working">Working</option><option value="not_working">Not working</option><option value="partially_working">Partially working</option></select></label>';
    h+='<button type="submit" class="ev-observation-submit">Send update</button><p class="ev-observation-message" role="status"></p>';
    h+='</form></details><small>Recent community reports, not official or operator-verified status. One update per place and detail per day.</small></section>';
  }
  h+='<button class="ev-report-pin" data-ev-report="1" data-lat="'+lat+'" data-lon="'+lon+'" data-name="'+esc(p.name||title)+'" data-operator="'+esc(p.operator||p.brand||'')+'" data-city="'+esc(f._city||'')+'">Suggest a correction</button></div>';
  return h;
}

/* ===== BLOCK:COMMUNITY-OBSERVATIONS ===== */
var OBS_DB=(window.SITE&&window.SITE.db)||{};
var OBS_ENDPOINT=(OBS_DB.url||"").replace(/\/$/,"")+"/functions/v1/ev-station-observations";
var OBS_KEY=OBS_DB.key||"";
var activeObservationPanel=null;
var OBS_VALUES={
  charger_status:[["working","Working"],["not_working","Not working"],["partially_working","Partially working"]],
  availability:[["available","Available"],["occupied","Occupied"],["queue","Queue"]],
  access:[["open","Open"],["restricted","Restricted"],["closed","Closed"]],
  cleanliness:[["clean","Clean"],["average","Average"],["dirty","Dirty"]],
  soap:[["available","Available"],["unavailable","Unavailable"]],
  drinking_water:[["available","Available"],["unavailable","Unavailable"]],
  restroom:[["available","Available"],["unavailable","Unavailable"]],
  lighting:[["good","Good"],["poor","Poor"]],
  security:[["feels_safe","Feels safe"],["concern","Safety concern"]]
};
var OBS_LABELS={
  charger_status:"Charger working",availability:"Availability",access:"Access",
  cleanliness:"Cleanliness",soap:"Soap",drinking_water:"Drinking water",
  restroom:"Restroom",lighting:"Lighting",security:"Personal safety"
};
function obsClientId(){
  var key="ev_obs_client_v1",value="";
  try{
    value=localStorage.getItem(key)||"";
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)){
      value=window.crypto&&crypto.randomUUID?crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,function(c){var r=Math.random()*16|0;return (c==="x"?r:(r&3|8)).toString(16);});
      localStorage.setItem(key,value);
    }
  }catch(e){value="";}
  return value;
}
function obsAgo(value){
  if(!value)return "time unavailable";
  var ms=Math.max(0,Date.now()-new Date(value).getTime()),mins=Math.floor(ms/60000);
  if(mins<1)return "just now";
  if(mins<60)return mins+" min ago";
  var hours=Math.floor(mins/60);
  if(hours<24)return hours+" h ago";
  return Math.floor(hours/24)+" d ago";
}
function obsHeaders(){
  var h={"Accept":"application/json"};
  if(OBS_KEY){h.apikey=OBS_KEY;h.Authorization="Bearer "+OBS_KEY;}
  return h;
}
function loadObservationSummary(panel){
  if(!panel||!OBS_ENDPOINT)return;
  var key=panel.getAttribute("data-place-key");
  var summary=panel.querySelector(".ev-observation-summary");
  if(!key||!summary)return;
  fetch(OBS_ENDPOINT+"?place_key="+encodeURIComponent(key),{cache:"no-store"})
    .then(function(r){if(!r.ok)throw new Error("unavailable");return r.json();})
    .then(function(data){
      if(!panel.isConnected)return;
      summary.textContent="";
      var attrs=data.attributes||{},names=Object.keys(attrs);
      if(!names.length){summary.textContent="No community reports in the last 30 days.";return;}
      names.forEach(function(name){
        var item=attrs[name],line=document.createElement("div");
        line.className="ev-observation-line";
        var label=document.createElement("b");
        label.textContent=OBS_LABELS[name]||name;
        var detail=document.createElement("span");
        var reportCount=Number(item.reports_30d||0);
        var valueCounts=item.values||{};
        var valueNames=Object.keys(valueCounts);
        var mixed=valueNames.length>1?" · mixed: "+valueNames.map(function(v){return v.replace(/_/g," ")+" "+valueCounts[v];}).join(", "):"";
        detail.textContent=reportCount+" report"+(reportCount===1?"":"s")+" · latest report: "+String(item.latest_value||"unknown").replace(/_/g," ")+" · "+obsAgo(item.last_reported_at)+mixed;
        line.appendChild(label);line.appendChild(detail);
        if(!item.fresh){
          var stale=document.createElement("small");
          stale.textContent="Older than the "+item.freshness_hours+" h freshness window";
          line.appendChild(stale);
        }
        summary.appendChild(line);
      });
    })
    .catch(function(){if(summary)summary.textContent="Community updates could not be loaded right now.";});
}
function populateObservationValues(form){
  var attr=form.querySelector('select[name="attribute"]');
  var value=form.querySelector('select[name="value"]');
  if(!attr||!value)return;
  value.innerHTML="";
  (OBS_VALUES[attr.value]||[]).forEach(function(pair){
    var option=document.createElement("option");
    option.value=pair[0];option.textContent=pair[1];value.appendChild(option);
  });
}
document.addEventListener("change",function(e){
  var target=e.target;
  if(target&&target.matches&&target.matches('.ev-observation-form select[name="attribute"]'))populateObservationValues(target.form);
});
document.addEventListener("submit",function(e){
  var form=e.target;
  if(!form||!form.matches||!form.matches(".ev-observation-form"))return;
  e.preventDefault();
  var panel=form.closest("[data-ev-observation]"),message=form.querySelector(".ev-observation-message");
  var button=form.querySelector('button[type="submit"]');
  if(!panel||!message||!button)return;
  if(!OBS_KEY){message.textContent="Community updates are temporarily unavailable.";return;}
  var clientId=obsClientId();
  if(!clientId){message.textContent="Please enable first-party site storage to prevent duplicate reports.";return;}
  var payload={
    place_key:panel.getAttribute("data-place-key"),
    place_name:panel.getAttribute("data-place-name")||"EV charging location",
    city_slug:panel.getAttribute("data-city")||null,
    attribute:form.querySelector('[name="attribute"]').value,
    value:form.querySelector('[name="value"]').value,
    client_id:clientId
  };
  button.disabled=true;button.textContent="Sending…";message.textContent="";
  fetch(OBS_ENDPOINT,{method:"POST",headers:Object.assign({"Content-Type":"application/json"},obsHeaders()),body:JSON.stringify(payload)})
    .then(function(r){return r.json().catch(function(){return {};}).then(function(data){if(!r.ok){var er=new Error(data.error||"Could not send update.");er.status=r.status;throw er;}return data;});})
    .then(function(data){
      message.textContent=data.message||"Update received. Community observation, not official verification.";
      form.reset();populateObservationValues(form);loadObservationSummary(panel);
    })
    .catch(function(error){
      message.textContent=error.status===409?"You have already updated this detail for this place today.":(error.message||"Update could not be sent. Try again later.");
    })
    .finally(function(){button.disabled=false;button.textContent="Send update";});
});
map.on("popupopen",function(e){
  var root=e.popup&&e.popup.getElement?e.popup.getElement():null;
  activeObservationPanel=root&&root.querySelector("[data-ev-observation]");
  if(activeObservationPanel){
    var form=activeObservationPanel.querySelector(".ev-observation-form");
    if(form)populateObservationValues(form);
    loadObservationSummary(activeObservationPanel);
  }
});
map.on("popupclose",function(){activeObservationPanel=null;});
window.setInterval(function(){
  if(activeObservationPanel&&document.visibilityState==="visible")loadObservationSummary(activeObservationPanel);
},120000);
/* ===== END COMMUNITY-OBSERVATIONS ===== */

/* ===== BLOCK:JS-RENDER ===== */
function render(){
  if(cluster)map.removeLayer(cluster);
  cluster=mkCluster();
  markerByKey=Object.create(null);
  var visible=[];
  all.forEach(function(f){
    var p=f.properties||{};
    if(q&&JSON.stringify(p).toLowerCase().indexOf(q)<0)return;
    for(var k in flts)if(flts[k]&&(!TF[k]||!TF[k](p)))return;
    var lat=f.geometry.coordinates[1],lon=f.geometry.coordinates[0];
    var m=L_.circleMarker([lat,lon],{radius:7,weight:1.5,color:"#0b2430",
      fillColor:p.fee==="no"?"#10b981":(p.fee==="yes"?"#d97706":ac),fillOpacity:.96});
    m.bindPopup(pp(f),{maxWidth:320});
    markerByKey[featureKey(f)]=m;
    cluster.addLayer(m);
    visible.push(f);
  });
  map.addLayer(cluster);
  updateCount();
  try{window.dispatchEvent(new CustomEvent("ev-map-results",{detail:{features:visible,total:all.length}}));}catch(error){}
}
function updateCount(){
  if(!count)return;
  var b=map.getBounds(),n=0;
  for(var i=0;i<all.length;i++){
    var la=all[i].geometry.coordinates[1],lo=all[i].geometry.coordinates[0];
    if(b.contains([la,lo]))n++;
  }
  count.textContent=n.toLocaleString("en-IN")+" in view · "+all.length.toLocaleString("en-IN")+" total"+datasetFreshnessNote();
}
map.on("moveend zoomend",updateCount);

/* ===== BLOCK:JS-GEOCODING ===== */
function closeResults(){if(resultsEl){resultsEl.remove();resultsEl=null;}}
function showResults(list,cb,inp){
  closeResults();
  resultsEl=document.createElement("div");
  resultsEl.style.cssText="position:absolute;z-index:9999;background:#fff;border:1px solid #e2e8f0;border-radius:10px;box-shadow:0 10px 30px rgba(15,23,42,.18);max-height:250px;overflow:auto;min-width:260px;font-size:.85rem";
  list.forEach(function(it){
    var d=document.createElement("div");
    d.style.cssText="padding:9px 12px;cursor:pointer;border-bottom:1px solid #f1f5f9";
    d.textContent=it.label;
    d.onmouseover=function(){d.style.background="#f1f5f9";};
    d.onmouseout=function(){d.style.background="";};
    d.onclick=function(){cb(it);closeResults();};
    resultsEl.appendChild(d);
  });
  document.body.appendChild(resultsEl);
  var r=inp.getBoundingClientRect();
  resultsEl.style.left=r.left+"px";resultsEl.style.top=(r.bottom+6)+"px";
  resultsEl.style.width=Math.max(260,r.width)+"px";
}
var geocodeLastRequest=0,geocodeCache=Object.create(null);
function geocode(term,cb,isPostal){
  var clean=String(term||"").trim(),cacheKey=(isPostal?"postal:":"place:")+clean.toLowerCase();
  if(geocodeCache[cacheKey]){cb(geocodeCache[cacheKey]);return;}
  try{var saved=sessionStorage.getItem("ev-geocode:"+cacheKey);if(saved){var parsed=JSON.parse(saved);geocodeCache[cacheKey]=parsed;cb(parsed);return;}}catch(error){}
  var now=Date.now();
  if(now-geocodeLastRequest<1100){toast("Please wait a moment before searching another place");cb([]);return;}
  geocodeLastRequest=now;
  var endpoint=String(window.EV_GEOCODER_ENDPOINT||"https://nominatim.openstreetmap.org/search").replace(/\/$/,"");
  var query=isPostal?("postalcode="+encodeURIComponent(clean)):("q="+encodeURIComponent(clean));
  var u=endpoint+"?format=jsonv2&limit=5&email=skmstudio.services@gmail.com&"+query;
  fetch(u,{headers:{Accept:"application/json"},referrerPolicy:"strict-origin-when-cross-origin",cache:"force-cache"}).then(function(r){
    if(!r.ok)throw new Error("Place search unavailable");
    return r.json();
  }).then(function(d){
    var results=(d||[]).map(function(x){return{label:x.display_name,lat:+x.lat,lon:+x.lon};});
    geocodeCache[cacheKey]=results;
    try{sessionStorage.setItem("ev-geocode:"+cacheKey,JSON.stringify(results));}catch(error){}
    cb(results);
  }).catch(function(){cb([]);});
}
function parseOrigin(v,cb){
  v=(v||"").trim();
  var m=v.match(/^(-?\d{1,2}\.\d+)[ ,]+(-?\d{1,3}\.\d+)$/);
  if(m)return cb({lat:+m[1],lon:+m[2],label:v});
  var d=v.replace(/\s/g,"");
  if(/^[FfCc98Jj327Kk456LlMmPpTt]{10}$/.test(d)){
    var g=fromDigiPin(d);
    if(g)return cb({lat:g.lat,lon:g.lon,label:"DIGIPIN "+d.toUpperCase()});
    return cb(null);
  }
  if(/^\d{6}$/.test(v))return geocode(v,function(r){cb(r[0]||null);},true);
  if(v.length<3)return cb(null);
  geocode(v,function(r){cb(r[0]||null);});
}

/* ===== BLOCK:JS-SEARCH ===== */
function resolveQuery(v,cb){
  v=(v||"").trim();
  var m=v.match(/^(-?\d{1,2}\.\d+)[ ,]+(-?\d{1,3}\.\d+)$/);
  if(m)return cb([{label:"\ud83d\udccd "+v,lat:+m[1],lon:+m[2]}]);
  var d=v.replace(/\s/g,"");
  if(/^[FfCc98Jj327Kk456LlMmPpTt]{10}$/.test(d)){
    var g=fromDigiPin(d);
    if(g)return cb([{label:"\ud83d\uded1 DIGIPIN "+d.toUpperCase()+" (4m precision)",lat:g.lat,lon:g.lon}]);
  }
  if(/^\d{6}$/.test(v))return geocode(v,cb,true);
  if(v.length>=3)return geocode(v,cb,false);
  cb([]);
}
function bindSearch(inp){
  inp.placeholder="Search city, locality, charger or coordinates\\u2026";
  inp.setAttribute("autocomplete","off");
  inp.setAttribute("aria-describedby","map-search-privacy");
  inp.addEventListener("input",function(e){
    q=e.target.value.toLowerCase();
    render();
    closeResults();
  });
  inp.addEventListener("keydown",function(e){
    if(e.key!=="Enter")return;
    e.preventDefault();
    closeResults();
    var value=inp.value.trim();
    if(!value)return;
    resolveQuery(value,function(list){
      if(!list.length){toast("No place found. Try a full place name or coordinates.");return;}
      showResults(list,function(it){
        map.flyTo([it.lat,it.lon],Math.max(map.getZoom(),13),{duration:.8});
        if(searchMk)map.removeLayer(searchMk);
        searchMk=L_.circleMarker([it.lat,it.lon],{radius:9,color:"#0b2430",weight:3,fillColor:"#10b981",fillOpacity:1})
          .addTo(map).bindPopup("<b>"+esc(it.label)+"</b><br><span class='cpl' onclick='MA.clearPin()'>clear \\u2715</span>").openPopup();
      },inp);
    });
  });
}
var qEl=document.getElementById(EMBED?"kwq":"q");
if(qEl)bindSearch(qEl);
window.MA={clearPin:function(){if(searchMk){map.removeLayer(searchMk);searchMk=null;}}};
window.EVMap=window.EVMap||{};
window.EVMap.focusFeature=function(key){var marker=markerByKey[key];if(!marker)return;var point=marker.getLatLng();map.flyTo(point,Math.max(map.getZoom(),15),{duration:.8});window.setTimeout(function(){marker.openPopup();},450);};

/* ===== BLOCK:JS-ROUTE-COLOUR ===== */
var ROUTE_COLORS=[["#10B981","Brand green"],["#2563EB","Blue"],["#D97706","Amber"],["#DC2626","Red"],["#7C3AED","Violet"]];
function routeColor(){try{var c=localStorage.getItem("routecolor");if(c&&ROUTE_COLORS.some(function(x){return x[0]===c}))return c}catch(e){}return "#10B981";}
function setRouteColor(c){try{localStorage.setItem("routecolor",c)}catch(e){}if(dest&&nav.from)drawRoute(nav.from[0],nav.from[1],true);}

/* ===== BLOCK:JS-ROUTING ===== */
var originWrap=document.createElement("div");
originWrap.style.cssText="display:none;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0 0";
originWrap.innerHTML='<input id="origin" placeholder="From: place name, DIGIPIN or coordinates" '+
  'style="flex:1;min-width:200px;padding:10px 12px;border-radius:10px;border:1px solid #cbd5e1;font-family:inherit;font-size:.9rem">'+
  '<select id="route-mode" aria-label="Travel mode" style="padding:10px;border-radius:10px;border:1px solid #cbd5e1;background:#fff;font:inherit;font-size:.82rem"><option value="driving">Drive</option><option value="cycling">Cycle</option><option value="walking">Walk</option></select>'+
  '<button id="origingo" style="padding:10px 14px;border-radius:10px;border:none;background:'+ac+';color:#052e25;font-weight:800;cursor:pointer;font-size:.85rem">\\ud83e\\udded Draw route</button>'+
  '<button id="originme" style="padding:10px 12px;border-radius:10px;border:1px solid #cbd5e1;background:#fff;font-weight:800;cursor:pointer;font-size:.85rem">\\ud83d\\udccd My location</button>'+
  '<span class="route-provider-note">In-site directions · OSM data</span>';
var mapbar=(EMBED?mapEl.parentNode:mapEl.parentNode.querySelector(".mapbar"))||mapEl.parentNode;
/* #map is a SIBLING of .mapbar, not a child -> insert into the common parent before the map.
   (Was mapbar.insertBefore(originWrap,mapEl) -> NotFoundError killed the whole script on map pages.) */
try{ mapEl.parentNode.insertBefore(originWrap,mapEl); }catch(e){ mapbar.appendChild(originWrap); }
routeinfo=document.getElementById("routeinfo");
if(!routeinfo){
  routeinfo=document.createElement("span");routeinfo.id="routeinfo";
  routeinfo.style.cssText="display:none;font-size:.85rem;font-weight:700;color:#0f172a;background:"+(C.acsoft||"#ccfbf1")+";border:1px solid "+ac+";padding:6px 12px;border-radius:8px";
  try{ originWrap.parentNode.insertBefore(routeinfo,originWrap); }
  catch(e){ originWrap.parentNode.appendChild(routeinfo); }
}
MA.routeTo=function(lat,lon){
  originWrap.style.display="flex";
  if(routeinfo){routeinfo.style.display="inline-block";routeinfo.textContent="Pick your starting point \u2193";}

  dest=[lat,lon];
  try{originWrap.scrollIntoView({behavior:"smooth",block:"nearest"});}catch(e){}
  toast("Enter your starting point below");
  document.getElementById("origin").focus();
};
function setRouteInfo(html){if(routeinfo){routeinfo.style.display="inline-block";routeinfo.innerHTML=html;}}
var ROUTING_ENDPOINTS=Object.assign({},C.routingEndpoints||{});
function routingEndpointFor(mode){
  var configured=String(ROUTING_ENDPOINTS[mode]||"").replace(/\/$/,"");
  if(configured)return configured;
  var legacy=String(window.EV_ROUTING_ENDPOINT||C.routingEndpoint||"").replace(/\/$/,"");
  return legacy?legacy+"/route/v1/"+mode:"";
}
var routeResponse=null,routeAlternatives=[],selectedRouteIndex=0,routeLastRequestAt=0;
var routePanel=document.getElementById("route-details-panel");
var routeSummary=document.getElementById("route-summary");
var routeSteps=document.getElementById("route-instructions");
var routeAltPanel=document.getElementById("route-alternatives");
function routeMode(){
  var select=document.getElementById("route-mode");
  return select?select.value:"driving";
}
function formatDistance(metres){
  return metres>=1000?(metres/1000).toFixed(1)+" km":Math.round(metres)+" m";
}
function stepText(step){
  var maneuver=step.maneuver||{},type=maneuver.type||"continue",modifier=maneuver.modifier||"";
  var labels={
    depart:"Start",arrive:"Arrive at destination",turn:"Turn "+modifier,
    "new name":"Continue","continue":"Continue",merge:"Merge "+modifier,
    "on ramp":"Take the ramp","off ramp":"Take the exit",fork:"Keep "+modifier,
    roundabout:"Enter the roundabout",rotary:"Enter the rotary",
    "roundabout turn":"Take the roundabout exit",notification:"Continue",
    "end of road":"At the end of the road, turn "+modifier,"uturn":"Make a U-turn"
  };
  var label=labels[type]||("Continue"+(modifier?" "+modifier:""));
  var road=step.name||step.ref||"";
  if(road&&type!=="arrive")label+=" onto "+road;
  return label;
}
function renderRouteInstructions(route){
  if(!routePanel||!routeSteps)return;
  var legs=route.legs||[],steps=[];
  legs.forEach(function(leg){(leg.steps||[]).forEach(function(step){steps.push(step);});});
  nav.steps=steps;
  nav.currentStep=0;
  routeSteps.textContent="";
  steps.forEach(function(step,index){
    var li=document.createElement("li");
    li.className="route-step"+(index===0?" is-current":"");
    li.dataset.stepIndex=String(index);
    var number=document.createElement("span");number.className="route-step-number";number.textContent=String(index+1);
    var body=document.createElement("span");body.className="route-step-body";
    var instruction=document.createElement("strong");instruction.textContent=stepText(step);
    var meta=document.createElement("small");meta.textContent=formatDistance(Number(step.distance||0))+" · about "+Math.max(1,Math.round(Number(step.duration||0)/60))+" min";
    body.appendChild(instruction);body.appendChild(meta);li.appendChild(number);li.appendChild(body);
    routeSteps.appendChild(li);
  });
  if(routeSummary){
    var mode=routeMode();
    var modeLabel=mode==="cycling"?"Cycling":mode==="walking"?"Walking":"Driving";
    routeSummary.textContent=formatDistance(Number(route.distance||0))+" · about "+Math.max(1,Math.round(Number(route.duration||0)/60))+" min · "+modeLabel;
  }
  routePanel.hidden=false;
}
function showRouteChoice(index,fit){
  if(!routeAlternatives[index])return;
  selectedRouteIndex=index;
  var route=routeAlternatives[index];
  if(routeL)map.removeLayer(routeL);
  routeL=L_.layerGroup().addTo(map);
  routeAlternatives.forEach(function(item,i){
    if(i===index)return;
    var points=(item.geometry&&item.geometry.coordinates||[]).map(function(x){return [x[1],x[0]];});
    if(points.length>1)L_.polyline(points,{color:"#64748b",weight:4,opacity:.38,dashArray:"6 9",lineCap:"round"}).addTo(routeL);
  });
  var coords=(route.geometry&&route.geometry.coordinates||[]).map(function(x){return [x[1],x[0]];});
  if(coords.length<2){toast("The routing service returned an incomplete path.");return;}
  L_.polyline(coords,{color:"#ffffff",weight:11,opacity:.9,lineCap:"round",lineJoin:"round"}).addTo(routeL);
  L_.polyline(coords,{color:routeColor(),weight:6,opacity:.98,lineCap:"round",lineJoin:"round"}).addTo(routeL);
  if(fit)map.fitBounds(routeL.getBounds(),{padding:[36,36]});
  nav.geom=route.geometry.coordinates;
  renderRouteInstructions(route);
  if(routeAltPanel){
    routeAltPanel.textContent="";
    routeAlternatives.forEach(function(option,i){
      var button=document.createElement("button");
      button.type="button";button.className="route-alternative"+(i===index?" is-active":"");
      button.textContent=(i===0?"Recommended":"Alternative "+(i+1))+" · "+formatDistance(Number(option.distance||0))+" · "+Math.round(Number(option.duration||0)/60)+" min";
      button.setAttribute("aria-pressed",i===index?"true":"false");
      button.addEventListener("click",function(){showRouteChoice(i,true);});
      routeAltPanel.appendChild(button);
    });
  }
  var km=(Number(route.distance||0)/1000).toFixed(1),min=Math.round(Number(route.duration||0)/60);
  setRouteInfo("🧭 "+km+" km · ~"+min+" min "+(nav.active?"remaining":"route")+" <span class='cpl' onclick='MA.stopNav()'>■ stop live</span> <span class='cpl' onclick='MA.clearRoute()'>✕</span>");
}
function drawRoute(fLat,fLon,quiet){
  if(!dest){toast("Tap a "+C.poiname+" pin first");return;}
  var mode=routeMode();
  var endpoint=routingEndpointFor(mode);
  if(!endpoint){
    setRouteInfo("In-site directions need a configured routing service for "+mode+". You can still browse and filter the map.");
    toast("Directions are not configured for this travel mode.");
    return;
  }
  function requestAndRender(){
    var now=Date.now();
    if(now-routeLastRequestAt<1100){if(!quiet)toast("Please wait a moment before requesting another route.");return;}
    routeLastRequestAt=now;
    if(!quiet)toast("Calculating in-site route…");
    var coordinates=fLon+","+fLat+";"+dest[1]+","+dest[0];
    var url=endpoint+"/"+coordinates+"?overview=full&geometries=geojson&steps=true&alternatives=true";
    fetch(url,{headers:{Accept:"application/json"}}).then(function(response){
    if(!response.ok)throw new Error("Directions service returned HTTP "+response.status);
    return response.json();
  }).then(function(data){
    if(!data||data.code!=="Ok"||!Array.isArray(data.routes)||!data.routes.length)throw new Error("No route was returned for this journey.");
    routeResponse=data;routeAlternatives=data.routes;selectedRouteIndex=0;
    nav.from=[fLat,fLon];
    showRouteChoice(0,!quiet||!nav.active);
    if(!quiet)toast("Route and directions loaded inside EV Chargers Near Me");
  }).catch(function(error){
    setRouteInfo("Directions unavailable: "+esc(error&&error.message?error.message:"routing provider error"));
    if(!quiet)toast("Could not calculate this route. Check the routing service and try again.");
    });
  }
  if(window.EVConsent&&typeof window.EVConsent.requestRoute==="function")window.EVConsent.requestRoute(requestAndRender);
  else toast("Route privacy controls are unavailable. Please reload the page.");
}
/* ===== BLOCK:JS-LIVE-NAV ===== */
var nav={active:false,watch:null,umk:null,acirc:null,geom:null,from:null,lastCalc:0,steps:[],currentStep:0};
function hav(a,b,c,d){var R=6371000,t=Math.PI/180,dl=(c-a)*t,dn=(d-b)*t;
  var x=Math.sin(dl/2)*Math.sin(dl/2)+Math.cos(a*t)*Math.cos(c*t)*Math.sin(dn/2)*Math.sin(dn/2);
  return 2*R*Math.asin(Math.sqrt(x));}
function updateRouteProgress(lat,lon){
  if(!nav.steps||!nav.steps.length)return;
  var bestIndex=nav.currentStep||0,bestDistance=Infinity;
  nav.steps.forEach(function(step,index){
    var coords=step.geometry&&step.geometry.coordinates||[];
    for(var i=0;i<coords.length;i+=Math.max(1,Math.floor(coords.length/12))){
      var distance=hav(lat,lon,coords[i][1],coords[i][0]);
      if(distance<bestDistance){bestDistance=distance;bestIndex=index;}
    }
  });
  if(bestDistance<350&&bestIndex!==nav.currentStep){
    nav.currentStep=bestIndex;
    if(routeSteps){
      routeSteps.querySelectorAll(".route-step").forEach(function(node){
        var active=Number(node.dataset.stepIndex)===bestIndex;
        node.classList.toggle("is-current",active);
        if(active)node.scrollIntoView({block:"nearest",behavior:"smooth"});
      });
    }
  }
}
function distToRoute(la,lo){
  if(!nav.geom)return 1e9;
  var best=1e9;
  for(var i=0;i<nav.geom.length;i+=2){
    var d=hav(la,lo,nav.geom[i][1],nav.geom[i][0]);
    if(d<best)best=d;
  }
  return best;
}
function startNavAfterConsent(){
  if(!dest){toast("Pick a destination pin first");return;}
  if(!navigator.geolocation){toast("Geolocation not supported");return;}
  MA.stopNav();
  nav.active=true;
  toast("Live navigation on \u2014 follow the line");
  setRouteInfo("\ud83d\udccd locating you\u2026 <span class='cpl' onclick='MA.stopNav()'>\u25a0 stop</span>");
  nav.watch=navigator.geolocation.watchPosition(function(p){
    var la=p.coords.latitude,lo=p.coords.longitude,acc=p.coords.accuracy;
    updateRouteProgress(la,lo);
    if(!nav.umk){
      nav.umk=L_.circleMarker([la,lo],{radius:9,color:"#fff",weight:3,fillColor:"#2563eb",fillOpacity:1,zIndexOffset:1000}).addTo(map)
        .bindTooltip("You",{permanent:true,direction:"top",offset:[0,-10]});
      nav.acirc=L_.circle([la,lo],{radius:acc||50,color:"#2563eb",weight:1,fillColor:"#2563eb",fillOpacity:.12}).addTo(map);
      map.setView([la,lo],Math.max(map.getZoom(),15));
    }else{
      nav.umk.setLatLng([la,lo]);
      nav.acirc.setLatLng([la,lo]).setRadius(acc||50);
      if(!map.getBounds().pad(-.25).contains([la,lo]))map.panTo([la,lo]);
    }
    var dTo=hav(la,lo,dest[0],dest[1]);
    if(dTo<60){toast("\ud83c\udf89 You have arrived!");MA.stopNav();return;}
    var off=distToRoute(la,lo),now=Date.now();
    var moved=nav.from?hav(la,lo,nav.from[0],nav.from[1]):1e9;
    if(off>200){toast("Re-routing\u2026");drawRoute(la,lo,true);nav.lastCalc=now;return;}
    if((now-nav.lastCalc>25000&&moved>100)||!nav.geom){drawRoute(la,lo,true);nav.lastCalc=now;}
  },function(){toast("Location unavailable \u2014 check permission");MA.stopNav();},
  {enableHighAccuracy:true,maximumAge:3000,timeout:15000});
}
MA.stopNav=function(){
  if(nav.watch!==null){navigator.geolocation.clearWatch(nav.watch);nav.watch=null;}
  if(nav.umk){map.removeLayer(nav.umk);nav.umk=null;}
  if(nav.acirc){map.removeLayer(nav.acirc);nav.acirc=null;}
  if(nav.active){nav.active=false;toast("Live navigation off");}
  nav.geom=null;
};
function withLocationConsent(reason,callback){if(window.EVConsent&&typeof window.EVConsent.requestLocation==="function")window.EVConsent.requestLocation(reason,callback);else toast("Location controls are unavailable. Please reload the page.");}
MA.startNav=function(){withLocationConsent("live-navigation",startNavAfterConsent);};
MA.clearRoute=function(){if(nav.active)MA.stopNav();if(routeL){map.removeLayer(routeL);routeL=null;}routeAlternatives=[];nav.steps=[];nav.geom=null;if(routePanel)routePanel.hidden=true;if(routeSteps)routeSteps.textContent="";if(routeAltPanel)routeAltPanel.textContent="";if(routeinfo){routeinfo.textContent="";routeinfo.style.display="none";}};
var routeClearButton=document.getElementById("route-clear");
if(routeClearButton)routeClearButton.addEventListener("click",function(){MA.clearRoute();});
(function(){
  var target=null;
  try{target=new URLSearchParams(window.location.search).get("to");}catch(error){}
  if(!target)return;
  var match=target.match(/^(-?\\d{1,2}(?:\\.\\d+)?),\\s*(-?\\d{1,3}(?:\\.\\d+)?)$/);
  if(!match)return;
  var lat=Number(match[1]),lon=Number(match[2]);
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return;
  dest=[lat,lon];
  originWrap.style.display="flex";
  setRouteInfo("Destination selected · enter a starting point or choose My location");
  try{originWrap.scrollIntoView({behavior:"smooth",block:"nearest"});}catch(error){}
})();
function drawLine(a,b){
  if(routeL)map.removeLayer(routeL);
  routeL=L_.polyline([[a,b],[dest[0],dest[1]]],{color:ac,weight:4,dashArray:"8 8"}).addTo(map);
  map.fitBounds(routeL.getBounds(),{padding:[30,30]});
  setRouteInfo("\ud83e\udded straight-line shown (route service busy)");
}
document.getElementById("origingo").onclick=function(){
  parseOrigin(document.getElementById("origin").value,function(pt){
    if(!pt){toast("Could not find that place \u2014 try a pincode or lat,lon");return;}
    if(!dest){toast("Tap a "+C.poiname+" pin first, then route");return;}
    drawRoute(pt.lat,pt.lon);
  });
};
document.getElementById("originme").onclick=function(){
  if(!dest){toast("Tap a "+C.poiname+" pin first, then route");return;}
  if(!navigator.geolocation){toast("Geolocation not supported");return;}
  withLocationConsent("route-origin",function(){
    navigator.geolocation.getCurrentPosition(function(p){drawRoute(p.coords.latitude,p.coords.longitude);},
      function(){toast("Location not allowed — type your start point instead");},
      {enableHighAccuracy:true,timeout:12000,maximumAge:5000});
  });
};
(function(){
  var b=document.createElement("button");
  b.type="button";b.id="navbtn";
  b.textContent="\u25b6 Start live (follow me)";
  b.style.cssText="padding:10px 14px;border-radius:10px;border:2px solid "+ac+";background:#fff;color:#0f172a;font-weight:800;cursor:pointer;font-size:.85rem";
  b.onclick=function(){MA.startNav();};
  originWrap.insertBefore(b,originWrap.lastChild);
})();

/* ===== BLOCK:JS-EXTRAS ===== */
if(!EMBED){
  var locbtn=document.getElementById("locbtn");
  if(locbtn)locbtn.onclick=function(){
    if(!navigator.geolocation){toast("Geolocation is not supported by this browser");return;}
    withLocationConsent("map-centre",function(){
      navigator.geolocation.getCurrentPosition(function(p){map.flyTo([p.coords.latitude,p.coords.longitude],14,{duration:.8});},
        function(){toast("Location unavailable. Check browser permission settings.");},
        {enableHighAccuracy:true,timeout:12000,maximumAge:30000});
    });
  };
  var chips=document.getElementById("chips");
  if(chips)chips.querySelectorAll("a.chip").forEach(function(a){
    a.addEventListener("click",function(e){
      e.preventDefault();
      var slug=(a.getAttribute("href")||"").replace(/\//g,"");
      if(C.cities[slug])map.flyTo([C.cities[slug].lat,C.cities[slug].lon],11,{duration:.8});
    });
  });
  var fs=document.getElementById("filters");
  if(fs)fs.querySelectorAll(".fbtn").forEach(function(b){
    b.onclick=function(){flts[b.dataset.f]=!flts[b.dataset.f];b.classList.toggle("on");render();};
  });
  var addbtn=document.getElementById("addbtn"),addhint=document.getElementById("addhint");
  if(addbtn){
    addbtn.onclick=function(){
      if(map._adding){map._adding=false;addhint.style.display="none";map.getContainer().style.cursor="";return;}
      map._adding=true;addhint.style.display="block";map.getContainer().style.cursor="crosshair";
    };
    map.on("click",function(e){
      if(!map._adding)return;
      map._adding=false;addhint.style.display="none";map.getContainer().style.cursor="";
      suggest(e.latlng.lat,e.latlng.lng);
    });
  }
}else{
  /* embed mode: create city chips + search input if absent */
  var kc=document.getElementById("kwchips");
  if(kc&&!kc.children.length){
    Object.keys(C.cities).forEach(function(k,i){
      var b=document.createElement("button");
      b.type="button";b.textContent=C.cities[k].name;b.className="kwc"+(i===0?" on":"");
      b.onclick=function(){
        kc.querySelectorAll(".kwc").forEach(function(x){x.classList.remove("on");});
        b.classList.add("on");
        map.flyTo([C.cities[k].lat,C.cities[k].lon],11,{duration:.8});
      };
      kc.appendChild(b);
    });
  }
  if(!document.getElementById("kwq")){
    var sq=document.createElement("input");
    sq.id="kwq";sq.placeholder="Search any place, pincode or name\u2026";
    sq.style.cssText="width:100%;padding:10px 12px;border-radius:10px;border:1px solid #cbd5e1;font-family:inherit;font-size:.9rem;margin-bottom:8px;box-sizing:border-box";
    mapEl.parentNode.insertBefore(sq,mapEl);
    bindSearch(sq);
  }
  var near=document.getElementById("kwnear");
  if(near&&navigator.geolocation){
    near.onclick=function(){
      near.textContent="Locating\u2026";
      navigator.geolocation.getCurrentPosition(function(p){map.flyTo([p.coords.latitude,p.coords.longitude],13,{duration:1});near.textContent="Showing your area";},
        function(){near.textContent="Location unavailable";});
    };
  }
}

/* ===== BLOCK:JS-SUGGEST =====
   Fluid report/suggest card (never bleeds off screen) with one-tap quick options
   and a "newly added - N confirmations needed" badge. */
function confirmNeeded(){var S=window.SITE||{};return (S.confirmations&&S.confirmations.visitor)||75;}
function openSuggest(lat,lon){
  if(lat==null||lon==null){
    if(map&&map.getContainer){
      map._adding=true;
      var hint=document.getElementById("addhint");
      if(hint){hint.textContent="Tap the exact charger location on the map to continue.";hint.style.display="block";}
      map.getContainer().style.cursor="crosshair";
      if(typeof toast==="function")toast("Tap the exact charger location on the map");
    }
    return;
  }
  if(window.openEVChargerReport){window.openEVChargerReport({lat:lat,lon:lon,report_type:"new_station"});return;}
  var dp=(lat!=null&&lon!=null)?(getDigiPin(lat,lon)||"outside-range"):"";
  if(document.getElementById("sugx"))return;
  var ov=document.createElement("div");ov.id="sugx";ov.className="sug-ov";
  var picks=["\ud83d\udccd Location is wrong","\ud83d\udeaa Closed / gate locked","\u26a1 Not working","\ud83d\udcb0 Not free anymore","\ud83d\udd01 Duplicate entry","\u2795 Add a new place"];
  ov.innerHTML='<div class="sug-card">'
    +'<div class="sug-top"><b>\ud83d\udce2 Report or add a '+C.poiname+'</b><button class="sug-x" aria-label="Close">\u2715</button></div>'
    +(lat!=null?'<div class="sug-loc">\ud83d\udccd '+lat.toFixed(5)+', '+lon.toFixed(5)+' \u00b7 DIGIPIN <b>'+dp+'</b> <span class="cpl" onclick="copyT(\''+dp+'\')">copy</span></div>':'')
    +'<div class="sug-q">Tap what you see \u2014 takes one second:</div>'
    +'<div class="sug-picks">'+picks.map(function(t){return '<button type="button" class="sug-pick">'+t+'</button>';}).join("")+'</div>'
    +'<textarea class="sug-note" rows="2" placeholder="Optional: name, hours, notes\u2026"></textarea>'
    +'<div class="sug-badge">\ud83c\udd95 New places show as <b>\u201cnewly added \u2014 '+confirmNeeded()+' confirmations needed\u201d</b> until verified by visitors.</div>'
    +'<button class="sug-send">Send report</button>'
    +'<div class="sug-foot">Data \u00a9 OpenStreetMap (ODbL) \u00b7 fixes appear after review</div></div>';
  document.body.appendChild(ov);
  var picked=null;
  ov.querySelectorAll(".sug-pick").forEach(function(b){b.onclick=function(){ov.querySelectorAll(".sug-pick").forEach(function(x){x.classList.remove("on");});b.classList.add("on");picked=b.textContent;};});
  ov.querySelector(".sug-x").onclick=function(){ov.remove();};
  ov.addEventListener("click",function(e){if(e.target===ov)ov.remove();});
  ov.querySelector(".sug-send").onclick=function(){
    var note=ov.querySelector(".sug-note").value.trim();
    var DB=(window.SITE&&window.SITE.db)||{};
    try{
      fetch((DB.url||"")+"/rest/v1/"+(DB.feedbackTable||"popup_feedback_ev"),{method:"POST",
        headers:{"Content-Type":"application/json","apikey":DB.key,"Authorization":"Bearer "+DB.key,"Prefer":"return=minimal"},
        body:JSON.stringify({url:location.href,path:location.pathname,referrer:document.referrer||"",
          responded:true,response_type:"suggest",transcript:((picked||"")+" "+(note||"")).slice(0,500)+" | "+dp,
          shown_at:new Date().toISOString(),session_id:(sessionStorage.getItem("fbk_sid")||""),user_agent:navigator.userAgent.slice(0,200)})});
    }catch(e){}
    ov.querySelector(".sug-card").innerHTML='<div class="sug-thanks">\ud83d\udc4d <b>Thank you!</b><p>Your report goes into the review queue. New places need '+confirmNeeded()+' visitor confirmations before they show as verified.</p></div>';
    setTimeout(function(){ov.remove();},2000);
  };
}
function suggest(lat,lon){openSuggest(lat,lon);}

/* ===== BLOCK:JS-UI-BUILD =====
   Filters (were empty), city/town chips block (below the map, data-driven),
   corner action cluster, route-colour picker, PWA bottom tabs.
   All generated from CFG + localStorage - no page rebuild needed. */
(function(){
  var LS_RECENT="ma_recent", LS_FAV="ma_fav";
  function ls(k,d){try{var v=localStorage.getItem(k);return v===null?d:v}catch(e){return d}}
  function lsSet(k,v){try{localStorage.setItem(k,v)}catch(e){}}
  function el(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;return e;}
  function goCity(k){if(!C.cities[k])return;remember(k);map.flyTo([C.cities[k].lat,C.cities[k].lon],11,{duration:.8});}
  function remember(k){var r=(ls(LS_RECENT,"")||"").split(",").filter(Boolean);r=[k].concat(r.filter(function(x){return x!==k;}));lsSet(LS_RECENT,r.slice(0,8).join(","));}
  window.MA=window.MA||{};window.MA.rememberCity=remember;

  /* filters (container was empty -> filter buttons never existed) */
  var fs=document.getElementById("filters");
  if(fs&&!fs.children.length){
    (C.filters||[]).forEach(function(f){
      var b=el("button","fbtn",f.l);b.type="button";b.dataset.f=f.k;
      b.onclick=function(){flts[f.k]=!flts[f.k];b.classList.toggle("on");render();};
      fs.appendChild(b);
    });
  }

  /* city / town chips block - relocated to just below the map */
  var chips=document.getElementById("chips");
  if(chips&&!document.getElementById("chipsBlock")){
    var block=el("div","chipsblock");block.id="chipsBlock";
    block.appendChild(el("div","cb-head","<b>Browse by city &amp; area</b><span class=\"cb-hint\">tap to jump \u00b7 links open the city guide</span>"));
    var body=el("div","cb-body");
    function sec(label,keys,cls){
      var s=el("div","cb-sec"+(cls?" "+cls:""));
      s.appendChild(el("span","cb-lbl",label));
      var row=el("div","cb-row");
      keys.forEach(function(k){
        if(!C.cities[k])return;
        var a=el("a","cb-chip",C.cities[k].name);a.href="/"+k+"/";
        a.onclick=function(e){e.preventDefault();goCity(k);};
        row.appendChild(a);
      });
      s.appendChild(row);return s;
    }
    body.appendChild(sec("Cities",Object.keys(C.cities),""));
    if(C.towns&&C.towns.length){
      var t=el("div","cb-sec cb-more-sec");
      t.appendChild(el("span","cb-lbl","Popular towns &amp; districts"));
      var tr=el("div","cb-row");
      C.towns.forEach(function(x){var a=el("a","cb-chip",x.n);a.href=x.u||"#";a.onclick=function(e){if(x.lat&&x.lon){e.preventDefault();map.flyTo([x.lat,x.lon],12,{duration:.8});}};tr.appendChild(a);});
      t.appendChild(tr);body.appendChild(t);
    }
    var rec=(ls(LS_RECENT,"")||"").split(",").filter(Boolean);
    if(rec.length){body.appendChild(sec("\ud83d\udd58 Recent",rec,""));}
    var favs=(ls(LS_FAV,"")||"").split(",").filter(Boolean);
    if(favs.length){body.appendChild(sec("\u2b50 Favourites",favs,""));}
    block.appendChild(body);
    var more=el("button","cb-more","Hide \u25b4");more.type="button";
    more.onclick=function(){var closed=block.classList.toggle("cb-closed");more.textContent=closed?"Show more \u25be":"Hide \u25b4";};
    block.appendChild(more);
    if(mapEl.parentNode)mapEl.parentNode.insertBefore(block,mapEl.nextSibling);
  }
  /* Add-spot control remains available for reviewed contributions. */

  /* route colour picker (inside the origin bar) */
  try{
    var orw=document.getElementById("origin")&&document.getElementById("origin").closest("div");
    if(orw&&!document.getElementById("routeColors")){
      var wrap=el("span","rc-wrap");wrap.id="routeColors";
      wrap.appendChild(el("span","rc-lbl","Route colour:"));
      ROUTE_COLORS.forEach(function(c){
        var d=el("button","rc-dot");d.type="button";d.title=c[1];d.style.background=c[0];
        if(routeColor()===c[0])d.classList.add("on");
        d.onclick=function(){setRouteColor(c[0]);wrap.querySelectorAll(".rc-dot").forEach(function(x){x.classList.remove("on");});d.classList.add("on");};
        wrap.appendChild(d);
      });
      orw.appendChild(wrap);
    }
  }catch(e){}

  /* corner action cluster - collapsible, one-word labels, open by default for new visitors */
  if(!document.getElementById("cornerCluster")){
    var cl=el("div","cornerCluster");cl.id="cornerCluster";
    var st=ls("ma_corner","");
    var mobileDefault=!!(window.matchMedia&&window.matchMedia("(max-width:700px)").matches);
    if(!st)st=mobileDefault?"closed":"open";
    if(st!=="closed")cl.classList.add("open");
    function cbtn(id,icon,label,fn){var b=el("button","cbtn","<span class=\"cb-lb\">"+label+"</span><span class=\"cb-ic\">"+icon+"</span>");b.id=id;b.type="button";b.title=label;b.setAttribute("aria-label",label);b.onclick=fn;return b;}
    cl.appendChild(cbtn("cbMapTheme","\ud83c\udf19","Map colour",cycleMapTheme));
    mapThemeBtn=document.getElementById("cbMapTheme");
    cl.appendChild(cbtn("cbFav","\u2b50","Favourite",function(){
      var c=map.getCenter(),best=null,bd=1e9;
      Object.keys(C.cities).forEach(function(k){var d=Math.pow(C.cities[k].lat-c.lat,2)+Math.pow(C.cities[k].lon-c.lng,2);if(d<bd){bd=d;best=k;}});
      if(!best)return;
      var favs=(ls(LS_FAV,"")||"").split(",").filter(Boolean);var i=favs.indexOf(best);
      if(i<0){favs.push(best);toast(C.cities[best].name+" added to favourites");}else{favs.splice(i,1);toast(C.cities[best].name+" removed");}
      lsSet(LS_FAV,favs.join(","));
    }));
    cl.appendChild(cbtn("cbReport","\ud83d\udce2","Report",function(){openSuggest();}));
    cl.appendChild(cbtn("cbFeedback","\ud83d\udcac","Feedback",function(){if(window.openFeedback)window.openFeedback();else toast("Feedback: use the popup or email us");}));
    cl.appendChild(cbtn("cbTheme","\ud83d\udca1","Theme",function(){var b=document.getElementById("themeBtn");if(b)b.click();}));
    var isOpen=cl.classList.contains("open");
    var tog=el("button","cbtn cbtoggle","<span class=\"cb-ic\">"+(isOpen?"\u25be":"\ud83e\uddf0")+"</span>");
    tog.type="button";tog.id="cbToggle";tog.title="Show / hide map tools";
    tog.setAttribute("aria-label","Show / hide map tools");
    tog.setAttribute("aria-expanded",isOpen?"true":"false");
    tog.onclick=function(){
      var open=cl.classList.toggle("open");
      lsSet("ma_corner",open?"open":"closed");
      tog.innerHTML="<span class=\"cb-ic\">"+(open?"\u25be":"\ud83e\uddf0")+"</span>";
      tog.setAttribute("aria-expanded",open?"true":"false");
    };
    cl.appendChild(tog);
    if(L_.DomEvent){
      L_.DomEvent.disableClickPropagation(cl);
      L_.DomEvent.disableScrollPropagation(cl);
    }
    /* Anchor map actions to the map itself so they never cover search or filters. */
    mapEl.appendChild(cl);
  }

  /* PWA bottom tabs (mobile) - app-like bar with a centre circular Add button */
  if(!EMBED&&!document.getElementById("pwaTabs")){
    var tabs=el("nav","pwatabs");tabs.id="pwaTabs";
    function tab(href,icon,label,fn){var a=el("a","pwtab","<span class=\"pt-ic\">"+icon+"</span>");a.title=label;a.setAttribute("aria-label",label);a.href=href;
      a.onclick=function(e){if(fn){e.preventDefault();fn();}else{var t=document.querySelector(href);if(t){e.preventDefault();t.scrollIntoView({behavior:"smooth",block:"start"});}}};return a;}
    tabs.appendChild(tab("#map","\ud83d\uddfa","Map"));
    tabs.appendChild(tab("#block-content","\ud83d\udd0c","Guides"));
    var add=el("button","pwadd","\u2795");add.type="button";add.title="Add a place";add.setAttribute("aria-label","Add a place");
    add.onclick=function(){openSuggest();};
    tabs.appendChild(add);
    tabs.appendChild(tab("#block-what-does-charging-cost","\ud83d\udcb0","Costs"));
    tabs.appendChild(tab("#block-frequently-asked-questions","\u2753","FAQ"));
    document.body.appendChild(tabs);
  }
})();

loadAll();
})();
