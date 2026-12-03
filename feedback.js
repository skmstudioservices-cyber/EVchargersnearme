(function(){
  "use strict";
  var DB=(window.SITE&&window.SITE.db)||{};
  var SB_URL=DB.url||"https://timnrnmmmmuqmcnuaend.supabase.co";
  var SB_KEY=DB.key||"sb_publishable_HDo7lgQV4FBbLmfmSmTVmA_mT7NJIJ8";
  var SB_TABLE=DB.feedbackTable||"popup_feedback_ev";
  var OPEN_ID="ev-feedback-modal";
  function randomId(){
    try{return window.crypto&&crypto.randomUUID?crypto.randomUUID():"s"+Date.now().toString(36)+Math.random().toString(36).slice(2);}
    catch(error){return "s"+Date.now().toString(36);}
  }
  function close(node){if(node&&node.parentNode)node.parentNode.removeChild(node);}
  function openFeedback(){
    if(document.getElementById(OPEN_ID))return;
    var overlay=document.createElement("div");
    overlay.id=OPEN_ID;
    overlay.className="ev-feedback-overlay";
    overlay.innerHTML=
      '<section class="ev-feedback-card" role="dialog" aria-modal="true" aria-labelledby="ev-feedback-title">'+
        '<header class="ev-feedback-head"><div><span>YOUR FEEDBACK</span><h2 id="ev-feedback-title">Help improve this map</h2></div><button type="button" data-close aria-label="Close feedback">×</button></header>'+
        '<p>Tell us what is missing or incorrect. Nothing is sent until you press Send feedback.</p>'+
        '<div class="ev-feedback-quick" aria-label="Quick feedback">'+
          '<button type="button" data-quick="Found a useful charger on this map">Useful map</button>'+
          '<button type="button" data-quick="No usable charger near my selected area">No nearby charger</button>'+
          '<button type="button" data-quick="Charger details appear incorrect">Incorrect details</button>'+
          '<button type="button" data-quick="Please add more charging locations">Add more locations</button>'+
        '</div>'+
        '<label class="ev-feedback-label" for="ev-feedback-message">Your message</label>'+
        '<textarea id="ev-feedback-message" rows="4" maxlength="500" placeholder="What would make this page more useful?"></textarea>'+
        '<label class="ev-feedback-consent"><input type="checkbox" id="ev-feedback-allow"> I agree to send this message with the current page address, the referring site domain and basic browser information. My device location is not included.</label>'+
        '<p class="ev-feedback-status" role="status" aria-live="polite"></p>'+
        '<div class="ev-feedback-actions"><button type="button" data-close class="ev-feedback-cancel">Cancel</button><button type="button" data-send class="ev-feedback-send">Send feedback</button></div>'+
        '<p class="ev-feedback-privacy">See the <a href="/privacy/" target="_blank" rel="noopener noreferrer">privacy policy</a>. Closing this panel sends nothing.</p>'+
      '</section>';
    document.body.appendChild(overlay);
    var message=overlay.querySelector("#ev-feedback-message");
    var consent=overlay.querySelector("#ev-feedback-allow");
    var status=overlay.querySelector(".ev-feedback-status");
    overlay.querySelectorAll("[data-close]").forEach(function(button){button.addEventListener("click",function(){close(overlay);});});
    overlay.addEventListener("click",function(event){if(event.target===overlay)close(overlay);});
    overlay.querySelectorAll("[data-quick]").forEach(function(button){
      button.addEventListener("click",function(){message.value=button.getAttribute("data-quick")||"";message.focus();});
    });
    overlay.querySelector("[data-send]").addEventListener("click",async function(){
      var value=String(message.value||"").trim();
      if(!value){status.textContent="Please enter a message or choose a quick option.";message.focus();return;}
      if(!consent.checked){status.textContent="Please agree to the feedback data use before sending.";consent.focus();return;}
      if(!SB_KEY||!SB_URL){status.textContent="Feedback is temporarily unavailable.";return;}
      var send=overlay.querySelector("[data-send]");
      var now=new Date().toISOString(),from="";
      try{from=document.referrer?new URL(document.referrer).origin:"";}catch(error){}
      var payload={
        url:location.origin+location.pathname,
        path:location.pathname,
        referrer:from,
        delay_seconds:0,
        shown_at:now,
        responded:true,
        response_type:"text",
        transcript:value.slice(0,500),
        session_id:randomId(),
        user_agent:String(navigator.userAgent||"").slice(0,200)
      };
      send.disabled=true;send.textContent="Sending…";
      try{
        var response=await fetch(SB_URL.replace(/\/$/,"")+"/rest/v1/"+SB_TABLE,{
          method:"POST",
          headers:{"Content-Type":"application/json","apikey":SB_KEY,"Authorization":"Bearer "+SB_KEY,"Prefer":"return=minimal"},
          body:JSON.stringify(payload)
        });
        if(!response.ok)throw new Error("Feedback could not be saved. Please try again later.");
        overlay.querySelector(".ev-feedback-card").innerHTML='<div class="ev-feedback-success"><span>✓</span><h2>Thank you</h2><p>Your feedback has been received.</p><button type="button" data-done>Done</button></div>';
        overlay.querySelector("[data-done]").addEventListener("click",function(){close(overlay);});
      }catch(error){
        status.textContent=error.message||"Could not send feedback.";
        send.disabled=false;send.textContent="Send feedback";
      }
    });
    message.focus();
  }
  window.openFeedback=openFeedback;
})();