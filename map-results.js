(function(){
  "use strict";
  var list=document.getElementById("map-results-list");
  var count=document.getElementById("map-results-count");
  if(!list)return;
  var current=[],limit=40,selectedKey="";
  function featureKey(f){
    var p=f.properties||{},xy=f.geometry&&f.geometry.coordinates||[];
    return String(f.id||(p.osm_type&&p.osm_id?p.osm_type+"/"+p.osm_id:((f._city||p._city||"")+":"+xy[1]+","+xy[0])));
  }
  function el(tag,cls,value){
    var node=document.createElement(tag);
    if(cls)node.className=cls;
    if(value!==undefined)node.textContent=value;
    return node;
  }
  function power(p){
    var raw=p.maxpower||p.max_power||p["output:power"]||p["charging_station:output"]||"";
    var match=String(raw).match(/[0-9]+(?:\.[0-9]+)?/);
    return match?match[0]+" kW":"";
  }
  function connectors(p){
    var out=[];
    if(p["socket:type2_combo"]&&p["socket:type2_combo"]!=="no")out.push("CCS2");
    if(p["socket:type2"]&&p["socket:type2"]!=="no")out.push("Type 2");
    if(p["socket:chademo"]&&p["socket:chademo"]!=="no")out.push("CHAdeMO");
    if(p["socket:tesla_supercharger"]&&p["socket:tesla_supercharger"]!=="no")out.push("Tesla");
    return out.slice(0,3);
  }
  function card(f){
    var p=f.properties||{},key=featureKey(f),city=(window.CFG&&window.CFG.cities&&(window.CFG.cities[f._city||p._city]||{}))||{};
    var title=p.name||p.operator||p.brand||"Mapped charging location";
    var place=[p["addr:suburb"],p["addr:neighbourhood"],p["addr:city"],city.name,city.country].filter(Boolean);
    var meta=Array.from(new Set(place)).join(" · ")||"Location details not recorded";
    var button=el("button","map-result-card");
    button.type="button";button.dataset.featureKey=key;
    button.setAttribute("role","listitem");
    button.setAttribute("aria-pressed",key===selectedKey?"true":"false");
    var heading=el("span","map-result-title",title);
    var subtitle=el("span","map-result-subtitle",meta);
    var tags=el("span","map-result-tags");
    connectors(p).forEach(function(v){tags.appendChild(el("span","",v));});
    var kw=power(p);if(kw)tags.appendChild(el("span","",kw));
    if(p.operator||p.brand)tags.appendChild(el("span","",p.operator||p.brand));
    var foot=el("span","map-result-foot");
    foot.appendChild(el("small","map-result-status","Directory record · not live status"));
    foot.appendChild(el("small","map-result-open","View on map ↗"));
    button.appendChild(heading);button.appendChild(subtitle);
    if(tags.childNodes.length)button.appendChild(tags);
    button.appendChild(foot);
    button.addEventListener("click",function(){
      selectedKey=key;
      if(window.EVMap&&typeof window.EVMap.focusFeature==="function")window.EVMap.focusFeature(key);
      list.querySelectorAll(".map-result-card").forEach(function(node){node.setAttribute("aria-pressed",node.dataset.featureKey===key?"true":"false");});
    });
    return button;
  }
  function draw(){
    list.textContent="";
    var visible=current.slice(0,limit);
    if(!visible.length){
      list.appendChild(el("div","map-results-empty","No matching map records. Try another name, operator or connector."));
    }else{
      visible.forEach(function(f){list.appendChild(card(f));});
    }
    var old=list.parentNode.querySelector(".map-results-more");
    if(old)old.remove();
    if(current.length>limit){
      var more=el("button","map-results-more","Show "+Math.min(40,current.length-limit)+" more");
      more.type="button";
      more.addEventListener("click",function(){limit=Math.min(current.length,limit+40);draw();});
      list.parentNode.appendChild(more);
    }
  }
  window.addEventListener("ev-map-results",function(event){
    current=Array.isArray(event.detail&&event.detail.features)?event.detail.features:[];
    limit=40;
    if(count)count.textContent=current.length.toLocaleString("en-IN");
    draw();
  });
})();