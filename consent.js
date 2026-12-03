(function(){
  "use strict";
  var KEY="ev-consent-v1";
  var root=document.getElementById("ev-consent-root");
  if(!root)return;
  var banner=root.querySelector("#ev-consent-banner");
  var preferences=root.querySelector("#ev-consent-preferences");
  var locationDialog=root.querySelector("#ev-location-consent");
  var routeDialog=root.querySelector("#ev-route-consent");
  var analyticsToggle=root.querySelector("#ev-consent-analytics");
  var locationCallback=null;
  var routeCallback=null;
  var analyticsLoaded=false;

  function read(){
    try{
      var value=JSON.parse(localStorage.getItem(KEY)||"null");
      if(!value||value.version!==1)return null;
      return {essential:true,analytics:value.analytics===true,updatedAt:value.updatedAt||null};
    }catch(error){return null;}
  }
  function has(category){
    if(category==="essential")return true;
    var state=read();
    return !!(state&&category==="analytics"&&state.analytics===true);
  }
  function applyAnalytics(){
    if(!has("analytics"))return;
    if(window.gtag){
      window.gtag("consent","update",{analytics_storage:"granted"});
      return;
    }
    if(analyticsLoaded)return;
    analyticsLoaded=true;
    window.dataLayer=window.dataLayer||[];
    window.gtag=function(){window.dataLayer.push(arguments);};
    window.gtag("consent","default",{analytics_storage:"granted",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});
    window.gtag("js",new Date());
    window.gtag("config","G-ZE1GR23S8E");
    var google=document.createElement("script");
    google.async=true;
    google.src="https://www.googletagmanager.com/gtag/js?id=G-ZE1GR23S8E";
    document.head.appendChild(google);
    var firstParty=document.createElement("script");
    firstParty.src="/js/analytics.js";
    firstParty.async=true;
    document.body.appendChild(firstParty);
  }
  function save(analytics){
    var value={version:1,essential:true,analytics:analytics===true,updatedAt:new Date().toISOString()};
    try{localStorage.setItem(KEY,JSON.stringify(value));}catch(error){}
    banner.hidden=true;
    if(value.analytics)applyAnalytics();
    else if(window.gtag)window.gtag("consent","update",{analytics_storage:"denied"});
    window.dispatchEvent(new CustomEvent("ev-consent-change",{detail:value}));
  }
  function showDialog(dialog){
    if(!dialog)return;
    if(typeof dialog.showModal==="function")dialog.showModal();
    else dialog.setAttribute("open","");
  }
  function closeDialog(dialog){
    if(!dialog)return;
    if(typeof dialog.close==="function"&&dialog.open)dialog.close();
    else dialog.removeAttribute("open");
  }
  function openPreferences(){
    var state=read();
    analyticsToggle.checked=!!(state&&state.analytics);
    showDialog(preferences);
  }
  function requestRoute(callback){
    var sessionApproved=false;
    try{sessionApproved=sessionStorage.getItem("ev-route-consent-v1")==="yes";}catch(error){}
    if(sessionApproved){callback();return;}
    routeCallback=typeof callback==="function"?callback:null;
    var provider=window.CFG&&window.CFG.routingProviderLabel?window.CFG.routingProviderLabel:"the configured routing service";
    var routeDescription=root.querySelector("#ev-route-description");
    if(routeDescription)routeDescription.textContent="Your start and destination coordinates will be sent to "+provider+" to calculate your route and turn-by-turn steps. The provider may keep request logs. This does not enable device location tracking.";
    showDialog(routeDialog);
  }

  function requestLocation(reason,callback){
    var sessionApproved=false;
    try{sessionApproved=sessionStorage.getItem("ev-location-consent-v1")==="yes";}catch(error){}
    if(sessionApproved){callback();return;}
    locationCallback=typeof callback==="function"?callback:null;
    var detail=locationDialog.querySelector("#ev-location-description");
    if(detail){
      detail.textContent=reason==="live-navigation"
        ?"Your device location will be used while live navigation is active to show your position and recalculate the route. The browser will ask separately for permission. Route coordinates are sent to the routing provider shown in the map controls."
        :"Your device location will be used to centre the map around you. The browser will ask separately for permission. Your location is not used for analytics.";
    }
    showDialog(locationDialog);
  }

  root.querySelector("[data-consent-accept]").addEventListener("click",function(){save(true);});
  root.querySelector("[data-consent-reject]").addEventListener("click",function(){save(false);});
  root.querySelector("[data-consent-settings]").addEventListener("click",openPreferences);
  root.querySelector("[data-consent-close]").addEventListener("click",function(){closeDialog(preferences);});
  root.querySelector("[data-consent-save]").addEventListener("click",function(){save(analyticsToggle.checked);closeDialog(preferences);});
  document.querySelectorAll("[data-ev-consent-settings]").forEach(function(button){button.addEventListener("click",openPreferences);});
  root.querySelector("[data-location-cancel]").addEventListener("click",function(){locationCallback=null;closeDialog(locationDialog);});
  root.querySelector("[data-route-cancel]").addEventListener("click",function(){routeCallback=null;closeDialog(routeDialog);});
  root.querySelector("[data-route-allow]").addEventListener("click",function(){
    var callback=routeCallback;routeCallback=null;
    try{sessionStorage.setItem("ev-route-consent-v1","yes");}catch(error){}
    closeDialog(routeDialog);
    if(callback)callback();
  });
  root.querySelector("[data-location-allow]").addEventListener("click",function(){
    var callback=locationCallback;locationCallback=null;
    try{sessionStorage.setItem("ev-location-consent-v1","yes");}catch(error){}
    closeDialog(locationDialog);
    if(callback)callback();
  });

  window.EVConsent={
    has:has,
    openPreferences:openPreferences,
    requestLocation:requestLocation,
    requestRoute:requestRoute,
    get:function(){return read()||{essential:true,analytics:false,updatedAt:null};}
  };
  var current=read();
  if(!current)banner.hidden=false;
  else if(current.analytics)applyAnalytics();
})();