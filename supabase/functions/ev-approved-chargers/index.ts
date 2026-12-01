import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Content-Type":"application/geo+json; charset=utf-8","Cache-Control":"public, max-age=300, s-maxage=600"};
Deno.serve(async (req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="GET")return new Response(JSON.stringify({error:"Method not allowed"}),{status:405,headers:cors});
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)return new Response(JSON.stringify({error:"Server configuration is incomplete"}),{status:503,headers:cors});
 try{
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await db.from("ev_charger_reports").select("id,charger_name,operator,lat,lon,city_slug,address,connector_types,power_kw,opening_hours,access_info,digipin,reviewed_at").eq("status","approved").order("reviewed_at",{ascending:false}).limit(2000);
  if(error)throw error;
  const features=(data||[]).map((r)=>({type:"Feature",id:"community/"+r.id,geometry:{type:"Point",coordinates:[Number(r.lon),Number(r.lat)]},properties:{name:r.charger_name,operator:r.operator||undefined,city_slug:r.city_slug,"addr:full":r.address||undefined,"socket:reported":(r.connector_types||[]).join(", ")||undefined,maxpower:r.power_kw?String(r.power_kw)+" kW":undefined,opening_hours:r.opening_hours||undefined,access:r.access_info||undefined,digipin:r.digipin||undefined,source:"Community report, reviewed",source_type:"community_approved",verification_status:"approved",reviewed_at:r.reviewed_at||undefined,community_report_id:r.id}}));
  return new Response(JSON.stringify({type:"FeatureCollection",name:"Approved community EV charger reports",generated_at:new Date().toISOString(),features}),{status:200,headers:cors});
 }catch(_e){return new Response(JSON.stringify({error:"Approved community data is temporarily unavailable"}),{status:503,headers:cors});}
});
