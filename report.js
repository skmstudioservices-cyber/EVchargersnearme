(function(){
  "use strict";
  var DB=(window.SITE&&window.SITE.db)||{};
  var API=(DB.url||"https://timnrnmmmmuqmcnuaend.supabase.co")+"/rest/v1/ev_charger_reports";
  var KEY=DB.key||"";
  var CITY_INDEX=window.EV_CITY_INDEX||[];
  var OVERLAY_ID="ev-report-modal";

  function esc(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
  function digipin(lat,lon){
    var grid=[["F","C","9","8"],["J","3","2","7"],["K","4","5","6"],["L","M","P","T"]];
    var minLat=2.5,maxLat=38.5,minLon=63.5,maxLon=99.5;
    if(lat<minLat||lat>maxLat||lon<minLon||lon>maxLon)return "";
    var out="";
    for(var i=0;i<10;i++){
      var ld=(maxLat-minLat)/4,nd=(maxLon-minLon)/4;
      var r=3-Math.floor((lat-minLat)/ld),c=Math.floor((lon-minLon)/nd);
      r=Math.max(0,Math.min(3,r));c=Math.max(0,Math.min(3,c));
      out+=grid[r][c];
      maxLat=minLat+ld*(4-r);minLat=minLat+ld*(3-r);
      minLon=minLon+nd*c;maxLon=minLon+nd*(c+1);
    }
    return out;
  }
  function nearestCity(lat,lon){
    var best=null,score=Infinity;
    CITY_INDEX.forEach(function(c){
      var d=(lat-c.lat)*(lat-c.lat)+Math.pow((lon-c.lon)*Math.cos(lat*Math.PI/180),2);
      if(d<score){score=d;best=c;}
    });
    return best?best.slug:"";
  }
  function showError(node,message){node.textContent=message;node.style.display="block";}
  function reportForm(opts){
    opts=opts||{};
    if(document.getElementById(OVERLAY_ID))return;
    var lat=Number(opts.lat),lon=Number(opts.lon);
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat<6||lat>38||lon<68||lon>98){
      alert("Please choose a point within India on the map.");
      return;
    }
    var pin=digipin(lat,lon),city=opts.city_slug||nearestCity(lat,lon);
    var overlay=document.createElement("div");
    overlay.id=OVERLAY_ID;
    overlay.className="ev-report-overlay";
    overlay.innerHTML=
      '<div class="ev-report-card" role="dialog" aria-modal="true" aria-labelledby="ev-report-title">'+
      '<div class="ev-report-head"><div><span class="ev-report-kicker">Community contribution</span><h2 id="ev-report-title">Add or correct a charger</h2></div><button type="button" class="ev-report-close" aria-label="Close">×</button></div>'+
      '<p class="ev-report-intro">Submissions are private to reviewers until approved. A report does not automatically appear on the public map.</p>'+
      '<div class="ev-report-location"><b>Selected location</b><span>'+lat.toFixed(5)+', '+lon.toFixed(5)+' · '+esc(pin||"DIGIPIN unavailable")+'</span><small>'+esc((CITY_INDEX.find(function(c){return c.slug===city;})||{}).name||"Nearest target city")+'</small></div>'+
      '<form id="ev-report-form">'+
      '<label>Report type<select name="report_type" required><option value="new_station">Add a missing charging station</option><option value="status_issue">Report a status or access issue</option><option value="location_issue">Correct this location</option><option value="details_correction">Correct connector, power or other details</option></select></label>'+
      '<label>Station name <input name="charger_name" maxlength="120" minlength="3" required value="'+esc(opts.name||"")+'" placeholder="Name shown on sign or operator app"></label>'+
      '<label>Operator or network (optional)<input name="operator" maxlength="120" value="'+esc(opts.operator||"")+'" placeholder="Operator name, if known"></label>'+
      '<label>Address or locality (optional)<input name="address" maxlength="240" placeholder="Street, area, landmark"></label>'+
      '<fieldset><legend>Connector types you can verify</legend><div class="ev-report-checks">'+
      '<label><input type="checkbox" name="connector" value="CCS2"> CCS2</label>'+
      '<label><input type="checkbox" name="connector" value="Type 2"> Type 2 (AC)</label>'+
      '<label><input type="checkbox" name="connector" value="CHAdeMO"> CHAdeMO</label>'+
      '<label><input type="checkbox" name="connector" value="GB/T DC"> GB/T DC</label>'+
      '<label><input type="checkbox" name="connector" value="GB/T AC"> GB/T AC</label>'+
      '</div></fieldset>'+
      '<div class="ev-report-row"><label>Power in kW (optional)<input type="number" name="power_kw" min="1" max="1000" step="0.1" placeholder="Only if shown by operator"></label><label>Opening hours (optional)<input name="opening_hours" maxlength="160" placeholder="As displayed"></label></div>'+
      '<label>Access notes (optional)<input name="access_info" maxlength="160" placeholder="Public, customer-only, gated, parking entry…"></label>'+
      '<label>Evidence URL (optional)<input name="source_url" type="url" maxlength="500" placeholder="https://operator.example/charger"></label>'+
      '<label>What should reviewers know?<textarea name="note" maxlength="500" rows="3" placeholder="Describe what you saw or what needs correcting."></textarea></label>'+
      '<input type="hidden" name="lat" value="'+lat+'"><input type="hidden" name="lon" value="'+lon+'"><input type="hidden" name="city_slug" value="'+esc(city)+'"><input type="hidden" name="digipin" value="'+esc(pin)+'">'+
      '<label class="ev-report-confirm"><input type="checkbox" name="confirm" required> I visited this point or have a reliable source for the details I am submitting.</label>'+
      '<label class="ev-report-confirm"><input type="checkbox" name="publication_consent" required> I agree that reviewers may publish these details on the public directory if the report is approved. I will not include personal contact details.</label>'+
      '<p class="ev-report-error" role="alert" style="display:none"></p>'+
      '<button type="submit" class="ev-report-submit">Send for review</button>'+
      '<p class="ev-report-privacy">The exact map pin you select is included in your report. No phone number or email is requested. Reports stay pending until reviewed; only approved details can appear publicly.</p>'+
      '</form></div>';
    document.body.appendChild(overlay);
    var form=overlay.querySelector("#ev-report-form");
    var typeSelect=form.querySelector('select[name="report_type"]');
    if(typeSelect&&opts.report_type)typeSelect.value=opts.report_type;
    var error=overlay.querySelector(".ev-report-error");
    overlay.querySelector(".ev-report-close").onclick=function(){overlay.remove();};
    overlay.addEventListener("click",function(e){if(e.target===overlay)overlay.remove();});
    form.addEventListener("submit",async function(e){
      e.preventDefault();
      error.style.display="none";
      var submit=form.querySelector('button[type="submit"]');
      if(!KEY){showError(error,"The submission service is not configured. Please try again later.");return;}
      var fd=new FormData(form);
      var power=String(fd.get("power_kw")||"").trim();
      var url=String(fd.get("source_url")||"").trim();
      if(url&&(!/^https:\/\//i.test(url))){showError(error,"Please use an https:// evidence link.");return;}
      var payload={
        report_type:String(fd.get("report_type")),
        charger_name:String(fd.get("charger_name")||"").trim(),
        operator:String(fd.get("operator")||"").trim()||null,
        lat:Number(fd.get("lat")),lon:Number(fd.get("lon")),
        city_slug:String(fd.get("city_slug")),
        address:String(fd.get("address")||"").trim()||null,
        connector_types:fd.getAll("connector").map(String),
        power_kw:power?Number(power):null,
        opening_hours:String(fd.get("opening_hours")||"").trim()||null,
        access_info:String(fd.get("access_info")||"").trim()||null,
        source_url:url||null,
        digipin:String(fd.get("digipin")||"").trim()||null,
        note:(function(){var userNote=String(fd.get("note")||"").trim().slice(0,340);var consentAt=new Date().toISOString();var audit="Publication consent: contributor agreed to reviewer processing and public display if approved at "+consentAt+".";return (userNote?userNote+"\\n\\n":"")+audit;})(),
        status:"pending"
      };
      if(payload.charger_name.length<3){showError(error,"Please enter the station name shown at the location.");return;}
      submit.disabled=true;submit.textContent="Sending…";
      try{
        var response=await fetch(API,{
          method:"POST",
          headers:{"Content-Type":"application/json","apikey":KEY,"Authorization":"Bearer "+KEY,"Prefer":"return=minimal"},
          body:JSON.stringify(payload)
        });
        if(!response.ok){
          var body=await response.text().catch(function(){return "";});
          throw new Error(body.indexOf("ev_charger_reports")>=0?"The report service is temporarily unavailable. Please try again later.":"The report could not be saved. Check the fields and try again.");
        }
        overlay.querySelector(".ev-report-card").innerHTML=
          '<div class="ev-report-success"><span>✓</span><h2>Report received</h2><p>Your contribution is now in the review queue. It will not appear on the public map until a reviewer approves it.</p><button type="button" class="ev-report-submit">Done</button></div>';
        overlay.querySelector(".ev-report-success button").onclick=function(){overlay.remove();};
      }catch(err){
        showError(error,err&&err.message?err.message:"Could not send your report. Please try again.");
        submit.disabled=false;submit.textContent="Send for review";
      }
    });
    var name=form.querySelector('input[name="charger_name"]');
    if(name&&!name.value)name.focus();
  }
  window.openEVChargerReport=reportForm;
  document.addEventListener("click",function(e){
    var btn=e.target&&e.target.closest?e.target.closest("[data-ev-report]"):null;
    if(!btn)return;
    reportForm({
      lat:Number(btn.getAttribute("data-lat")),
      lon:Number(btn.getAttribute("data-lon")),
      name:btn.getAttribute("data-name")||"",
      operator:btn.getAttribute("data-operator")||"",
      city_slug:btn.getAttribute("data-city")||"",
      report_type:"status_issue"
    });
  });
})();
