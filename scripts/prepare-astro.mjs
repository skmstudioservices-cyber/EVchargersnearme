import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const ROOT=process.cwd();
const PUBLIC=path.join(ROOT,"astro-public");
const TARGETS=JSON.parse(await readFile(path.join(ROOT,"data/city-targets.json"),"utf8")).cities;
const MANIFEST=JSON.parse(await readFile(path.join(ROOT,"data/manifest.json"),"utf8").catch(function(){return '{"cities":{},"total_features":0}';}));
const CITIES=MANIFEST.cities||{};
const NATIONAL=JSON.parse(await readFile(path.join(ROOT,"data/national-stats.json"),"utf8"));
if(!Array.isArray(TARGETS)||TARGETS.length<43)throw new Error("Expected at least 43 city targets.");

await rm(PUBLIC,{recursive:true,force:true});
await mkdir(PUBLIC,{recursive:true});
const ignoreDirs=new Set([".git",".github","node_modules","dist","astro-public",".astro","src","scripts","supabase","coverage","tests",".vercel"]);
const ignoreFiles=new Set(["index.html","package.json","package-lock.json","pnpm-lock.yaml","yarn.lock","astro.config.mjs",".nvmrc",".node-version",".gitignore","README.md","STRUCTURE.md","BLOCKS.md"]);

const CITY_SLUGS=new Set(TARGETS.map(city=>city.slug));
const STATIC_ROUTE_SLUGS=new Set(["about","digipin","privacy","sitemap","stations","guides","for-operators"]);
const legacyKeywordSlugs=[];
for(const item of await readdir(ROOT,{withFileTypes:true})){
 if(!item.isDirectory()||item.name.startsWith("."))continue;
 if(CITY_SLUGS.has(item.name)||STATIC_ROUTE_SLUGS.has(item.name)||ignoreDirs.has(item.name))continue;
 try{
  await stat(path.join(ROOT,item.name,"index.html"));
  legacyKeywordSlugs.push(item.name);
 }catch{}
}
legacyKeywordSlugs.sort();
const DYNAMIC_PAGE_SLUGS=new Set([...CITY_SLUGS,...legacyKeywordSlugs]);

async function copyTree(src,dst,top){
 await mkdir(dst,{recursive:true});
 for(const item of await readdir(src,{withFileTypes:true})){
  const from=path.join(src,item.name),to=path.join(dst,item.name);
  if(item.isDirectory()){
   if(ignoreDirs.has(item.name))continue;
   if(item.name.startsWith(".")&&item.name!==".well-known")continue;
   await copyTree(from,to,false);
  }else if(item.isFile()){
   if(item.name==="index.html"&&DYNAMIC_PAGE_SLUGS.has(path.basename(src)))continue;
   if(top&&ignoreFiles.has(item.name))continue;
   if(top&&item.name.startsWith("."))continue;
   if(/\.(py|log|bak|tmp)$/i.test(item.name))continue;
   await cp(from,to);
  }
 }
}
await copyTree(ROOT,PUBLIC,true);

// Give every deployed app build a matching service-worker and client version.
// Cloudflare Pages exposes CF_PAGES_COMMIT_SHA; GitHub Actions exposes GITHUB_SHA.
// Local builds use a deterministic hash of the runtime assets.
const commitFingerprint = String(process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA || "").replace(/[^a-f0-9]/gi, "");
let runtimeFingerprint = commitFingerprint;
if (runtimeFingerprint.length < 12) {
 const hash = createHash("sha256");
 for (const file of ["mapapp.js", "site.js", "pwa.js", "theme.css", "sw.js"]) {
  try { hash.update(await readFile(path.join(PUBLIC, file))); } catch {}
 }
 runtimeFingerprint = hash.digest("hex");
}
const appVersion = "ev-pwa-" + runtimeFingerprint.slice(0, 12);
for (const [file, marker] of [
 ["sw.js", /var VERSION="ev-pwa-[a-z0-9-]+"/i],
 ["pwa.js", /var APP_VERSION="ev-pwa-[a-z0-9-]+"/i],
]) {
 const target = path.join(PUBLIC, file);
 const source = await readFile(target, "utf8");
 if (!marker.test(source)) throw new Error("Could not find app version marker in " + file);
 const updated = source.replace(marker, file === "sw.js"
  ? 'var VERSION="' + appVersion + '"'
  : 'var APP_VERSION="' + appVersion + '"');
 await writeFile(target, updated, "utf8");
}
console.log("PWA build version: " + appVersion);

function decodeHtml(value){
 return String(value||"")
  .replace(/&#x([0-9a-f]+);/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)))
  .replace(/&#([0-9]+);/g,(_,num)=>String.fromCharCode(Number(num)))
  .replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&lt;/gi,"<")
  .replace(/&gt;/gi,">").replace(/&quot;/gi,'"').replace(/&apos;/gi,"'")
  .replace(/&#39;/gi,"'").replace(/&mdash;/gi,"—").replace(/&ndash;/gi,"–")
  .replace(/&middot;/gi,"·").replace(/&rsaquo;/gi,"›").replace(/&rsquo;/gi,"’")
  .replace(/&lsquo;/gi,"‘").replace(/&ldquo;/gi,"“").replace(/&rdquo;/gi,"”");
}
function plainText(value){
 return decodeHtml(String(value||"")
  .replace(/<script\b[\s\S]*?<\/script>/gi," ")
  .replace(/<style\b[\s\S]*?<\/style>/gi," ")
  .replace(/<br\s*\/?>/gi," ")
  .replace(/<\/(?:p|li|h[1-6]|div|section|article|details)>/gi," ")
  .replace(/<[^>]*>/g," "))
  .replace(/\s+/g," ").trim();
}
function metaContent(html,name){
 const tags=html.match(/<meta\b[^>]*>/gi)||[];
 const tag=tags.find(t=>t.toLowerCase().includes('name="'+name.toLowerCase()+'"')||t.toLowerCase().includes("name='"+name.toLowerCase()+"'"));
 const match=tag&&tag.match(/content=["']([^"']*)["']/i);
 return match?plainText(match[1]):"";
}
function slugTitle(slug){
 return slug.split("-").map(s=>s?s[0].toUpperCase()+s.slice(1):"").join(" ");
}
function normaliseText(value){
 return plainText(value).toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
}
const keywordPages=[];
const usedTitles=new Set();
const contentSignatures=new Map();
for(const slug of legacyKeywordSlugs){
 const source=path.join(ROOT,slug,"index.html");
 let html="";
 try{html=await readFile(source,"utf8");}catch{continue;}
 const titleMatch=html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
 const h1Match=html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
 const leadMatch=html.match(/<p\b[^>]*class=["'][^"']*\blead\b[^"']*["'][^>]*>([\s\S]*?)<\/p>/i);
 const answerMatch=html.match(/<div\b[^>]*class=["'][^"']*\bans\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
 const mainMatch=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
 const main=mainMatch?mainMatch[1]:html;
 const title=plainText(titleMatch?titleMatch[1]:"")||slugTitle(slug)+" | EV Chargers Near Me";
 const h1=plainText(h1Match?h1Match[1]:"")||slugTitle(slug);
 const description=metaContent(html,"description")||plainText(leadMatch?leadMatch[1]:"").slice(0,160);
 const intro=plainText(leadMatch?leadMatch[1]:"")||description;
 let quickAnswer=plainText(answerMatch?answerMatch[1]:"");
 quickAnswer=quickAnswer.replace(/^quick answer\s*/i,"").trim();
 const headingMatches=[...main.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)];
 const sections=[];
 let sectionIndex=0;
 for(let i=0;i<headingMatches.length;i++){
  const heading=plainText(headingMatches[i][1]);
  const bodyStart=headingMatches[i].index+headingMatches[i][0].length;
  const bodyEnd=i+1<headingMatches.length?headingMatches[i+1].index:main.length;
  const body=main.slice(bodyStart,bodyEnd);
  if(!heading||/^(faq|frequently asked|questions|related guides|related pages)/i.test(heading))continue;
  if(/id=["'](?:kwmap|block-map|map)["']/i.test(body))continue;
  const paragraphs=[...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m=>plainText(m[1])).filter(t=>t.length>=25);
  const points=[...body.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(m=>plainText(m[1])).filter(t=>t.length>=8).slice(0,12);
  if(!paragraphs.length&&!points.length)continue;
  sections.push({id:"keyword-section-"+(++sectionIndex),heading,body:paragraphs.slice(0,6).join(" "),points});
 }
 const details=[...main.matchAll(/<details\b[^>]*>([\s\S]*?)<\/details>/gi)];
 const faqs=[];
 for(const detail of details){
  const summary=detail[1].match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
  const answer=detail[1].match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
  const q=plainText(summary?summary[1]:""),a=plainText(answer?answer[1]:"");
  if(q&&a)faqs.push({q,a});
 }
 if(!faqs.length){
  const faqHeading=headingMatches.find(m=>/faq|frequently asked|common questions/i.test(plainText(m[1])));
  if(faqHeading){
   const start=faqHeading.index+faqHeading[0].length;
   const end=main.indexOf("<h2",start);
   const faqBody=main.slice(start,end<0?main.length:end);
   const questions=[...faqBody.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi)];
   for(let i=0;i<questions.length;i++){
    const aStart=questions[i].index+questions[i][0].length;
    const aEnd=i+1<questions.length?questions[i+1].index:faqBody.length;
    const answer=plainText((faqBody.slice(aStart,aEnd).match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)||[])[1]||"");
    const q=plainText(questions[i][1]);
    if(q&&answer)faqs.push({q,a:answer});
   }
  }
 }
 const allowedInternal=new Set([...DYNAMIC_PAGE_SLUGS,...STATIC_ROUTE_SLUGS]);
 const relatedLinks=[],seenLinks=new Set();
 for(const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
  const href=m[1].split("#")[0].split("?")[0],label=plainText(m[2]);
  const pathSlug=href.replace(/^\//,"").replace(/\/$/,"");
  if(!href.startsWith("/")||!pathSlug||pathSlug===slug||seenLinks.has(href)||!label)continue;
  if(!allowedInternal.has(pathSlug)&&!href.startsWith("/guides/"))continue;
  seenLinks.add(href);relatedLinks.push({href,label});
  if(relatedLinks.length>=8)break;
 }
 const wordSource=[intro,quickAnswer,...sections.flatMap(s=>[s.heading,s.body,...s.points]),...faqs.flatMap(f=>[f.q,f.a])].join(" ");
 const wordCount=(wordSource.match(/\b[\p{L}\p{N}]+\b/gu)||[]).length;
 const signature=normaliseText([intro,quickAnswer,...sections.flatMap(s=>[s.heading,s.body,...s.points]),...faqs.flatMap(f=>[f.q,f.a])].join(" ")).slice(0,6000);
 const duplicateOf=signature.length>100?contentSignatures.get(signature):null;
 if(signature.length>100&&!duplicateOf)contentSignatures.set(signature,slug);
 let uniqueTitle=title;
 if(usedTitles.has(uniqueTitle))uniqueTitle=title+" — "+slugTitle(slug);
 while(usedTitles.has(uniqueTitle))uniqueTitle+=" · "+slug;
 usedTitles.add(uniqueTitle);
 const cleanDescription=description.length>180?description.slice(0,177).replace(/\s+\S*$/,"")+"…":description;
 keywordPages.push({
  slug,title:uniqueTitle,description:cleanDescription,h1,intro,quickAnswer,sections,faqs,relatedLinks,
  wordCount,noindex:wordCount<80||sections.length<2||Boolean(duplicateOf),duplicateOf:duplicateOf||null
 });
}
await mkdir(path.join(ROOT,"src","data"),{recursive:true});
await writeFile(path.join(ROOT,"src","data","keyword-pages.generated.json"),JSON.stringify({
 generated:new Date().toISOString(),count:keywordPages.length,indexableCount:keywordPages.filter(p=>!p.noindex).length,
 duplicateCount:keywordPages.filter(p=>p.duplicateOf).length,pages:keywordPages
}),"utf8");
const publicData=path.join(PUBLIC,"data");
await mkdir(publicData,{recursive:true});
for(const city of TARGETS){
 const file=path.join(publicData,city.slug+".json");
 try{
  const data=JSON.parse(await readFile(file,"utf8"));
  if(data.type!=="FeatureCollection"||!Array.isArray(data.features))throw new Error("Invalid GeoJSON");
 }catch{
  await writeFile(file,JSON.stringify({type:"FeatureCollection",name:city.name,features:[]} ),"utf8");
 }
}
const combinedFeatures=[];
const indiaFeatures=[];
for(const city of TARGETS){
 const file=path.join(publicData,city.slug+".json");
 const collection=JSON.parse(await readFile(file,"utf8"));
 for(const feature of collection.features){
  const enriched={...feature,properties:{...(feature.properties||{}),_city:city.slug,_country:city.country||"India",_country_code:city.country_code||"IN"}};
  combinedFeatures.push(enriched);
  if((city.country_code||"IN")==="IN")indiaFeatures.push(enriched);
 }
}
const combinedGeoJSON={
 type:"FeatureCollection",
 name:"India EV charging locations",
 generated:MANIFEST.generated||null,
 generated_at:MANIFEST.data_updated_at||MANIFEST.generated_at||MANIFEST.generated||null,
 refresh_status:MANIFEST.refresh_status||"unknown",
 stale_city_count:Number(MANIFEST.stale_city_count||0),
 source:"OpenStreetMap contributors",
 license:"ODbL-1.0",
 target_city_count:TARGETS.length,
 city_count_with_points:new Set(combinedFeatures.map(feature=>feature.properties._city)).size,
 features:indiaFeatures
};
await writeFile(path.join(publicData,"india-ev-chargers.geojson"),JSON.stringify(combinedGeoJSON),"utf8");
const globalGeoJSON={...combinedGeoJSON,name:"Global EV charging locations",target_country_count:new Set(TARGETS.map(city=>city.country_slug||"india")).size,city_count_with_points:new Set(combinedFeatures.map(feature=>feature.properties._city)).size,features:combinedFeatures};
await writeFile(path.join(publicData,"global-ev-chargers.geojson"),JSON.stringify(globalGeoJSON),"utf8");

function esc(s){
 return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});
}
function quote(s){return JSON.stringify(s).replace(/</g,"\\u003c");}
const cityRows=TARGETS.map(function(city){
 const m=CITIES[city.slug]||{};
 return {slug:city.slug,name:city.name,state:city.state,country:city.country||"India",country_slug:city.country_slug||"india",country_code:city.country_code||"IN",lat:city.lat,lon:city.lon,count:Number(m.n||0),osm_count:Number(m.osm_n||m.n||0),community_count:Number(m.approved_community_reports||0),stats:m.stats||{},refresh_status:m.refresh_status||"unknown",last_successful_refresh:m.last_successful_refresh||MANIFEST.generated||null};
});
const populatedCityCount=cityRows.filter(function(c){return c.count>0;}).length;
const countryCount=new Set(cityRows.map(function(c){return c.country_slug||"india";})).size;
const indexableCityRows=cityRows.filter(function(c){return c.count>=5;});
const totalOsmFeatures=cityRows.reduce(function(sum,c){return sum+c.osm_count;},0);
const cityMap={};
cityRows.forEach(function(c){cityMap[c.slug]={name:c.name,state:c.state,country:c.country,country_slug:c.country_slug,country_code:c.country_code,lat:c.lat,lon:c.lon,count:c.count};});
const filters=[
 {k:"power60",l:"60 kW+ tagged",t:"Number(String(p.maxpower||p.max_power||p['output:power']||p['charging_station:output']||'').replace(/[^0-9.]/g,'')) >= 60"},
 {k:"power120",l:"120 kW+ tagged",t:"Number(String(p.maxpower||p.max_power||p['output:power']||p['charging_station:output']||'').replace(/[^0-9.]/g,'')) >= 120"}
];
const popup=[
 {k:"maxpower",l:"Maximum power (tagged)"},{k:"max_power",l:"Maximum power (tagged)"},
 {k:"output:power",l:"Power output (tagged)"},{k:"socket:type2_combo",l:"CCS2 (tagged)"},
 {k:"socket:type2",l:"Type 2 (tagged)"},{k:"socket:chademo",l:"CHAdeMO (tagged)"},
 {k:"opening_hours",l:"Opening hours (tagged)"},{k:"fee",l:"Fee information (tagged)"},{k:"source",l:"Data source"},{k:"verification_status",l:"Review status"}
];
const meta={generated:MANIFEST.generated||null,generated_at:MANIFEST.data_updated_at||MANIFEST.generated_at||MANIFEST.generated||null,refresh_status:MANIFEST.refresh_status||"unknown",stale_city_count:Number(MANIFEST.stale_city_count||0),source:"OpenStreetMap",license:"ODbL-1.0",total_features:Number(MANIFEST.total_features??totalOsmFeatures),target_city_count:TARGETS.length,city_count_with_points:Number(MANIFEST.city_count_with_points??populatedCityCount),indexable_city_count:indexableCityRows.length,note:MANIFEST.data_note||"Directory snapshot, not live charger availability."};
const cityConfig=[
 "/* Generated from data/city-targets.json and data/manifest.json. */",
 "(function(){",
 "var cities="+quote(cityMap)+";",
 "window.EV_CITY_INDEX="+quote(cityRows)+";",
 "window.EV_DATASET_META="+quote(meta)+";",
 "if(window.CFG){",
 "window.CFG.cities=Object.assign({},window.CFG.cities||{},cities);",
 "window.CFG.filters=window.CFG.filters||[];",
 quote(filters)+".forEach(function(f){if(!window.CFG.filters.some(function(x){return x.k===f.k;}))window.CFG.filters.push(f);});",
 "window.CFG.popup=window.CFG.popup||[];",
 quote(popup)+".forEach(function(f){if(!window.CFG.popup.some(function(x){return x.k===f.k;}))window.CFG.popup.push(f);});",
 'window.CFG.poiname="charging station";',
 "}",
 "})();"
].join("\n");
await writeFile(path.join(PUBLIC,"city-config.js"),cityConfig,"utf8");

function injectCityConfig(html){
 let out=html;
 if(!out.includes('src="/report.js"'))out=out.replace(/(<script\b[^>]*src=["']\/mapapp\.js["'][^>]*><\/script>)/i,'<script src="/report.js" defer></script>\n$1');
 if(!out.includes('src="/city-config.js"'))out=out.replace(/(<script\b[^>]*src=["']\/mapapp\.js["'][^>]*><\/script>)/i,'<script src="/city-config.js"></script>\n$1');
 return out;
}
function htmlList(items){return items.map(function(x){return "<li>"+esc(x)+"</li>";}).join("");}
function makeCityData(city,features){
 const cityManifest=CITIES[city.slug]||{};
 const citySnapshotDate=cityManifest.last_successful_refresh||MANIFEST.generated||null;
 const citySnapshotStale=cityManifest.refresh_status==="stale_last_good";
 const props=features.map(function(f){return f.properties||{};});
 const names=props.filter(function(p){return p.name;}).slice(0,6);
 const operators=Array.from(new Set(props.map(function(p){return p.operator||p.brand;}).filter(Boolean))).sort().slice(0,8);
 const connectors=Array.from(new Set(props.flatMap(function(p){return Object.keys(p).filter(function(k){return k.indexOf("socket:")===0&&p[k]&&p[k]!=="no";}).map(function(k){return k.replace("socket:","").toUpperCase();});}))).sort();
 const areas=Array.from(new Set(props.flatMap(function(p){return [p["addr:suburb"],p["addr:neighbourhood"],p["addr:district"],p["addr:city"]];}).filter(Boolean))).sort().slice(0,12);
 const power=props.filter(function(p){return p.maxpower||p.max_power||p["output:power"]||p["charging_station:output"];}).length;
 const named=props.filter(function(p){return p.name;}).length;
 const count=features.length;
 const parts=[
  '<nav class="ev-city-toc card" aria-label="On this page"><b>On this page</b><a href="#ev-city-data">Coverage overview</a><a href="#ev-city-connectors">Connectors</a><a href="#ev-city-operators">Operators</a><a href="#ev-city-areas">Areas</a><a href="#ev-city-named">Named locations</a><a href="#ev-city-use">How to use the map</a></nav>',
  '<section class="ev-city-data card" id="ev-city-data">',
  '<h2>'+esc(city.name)+' EV charging data snapshot · '+esc(city.country||"India")+'</h2>',
  '<p>The map currently contains <strong>'+count.toLocaleString("en-IN")+' mapped charger locations</strong> in '+esc(city.name)+', '+esc(city.country||"India")+'. This is a directory snapshot, not a live count of working or available chargers.</p>',
  '<div class="ev-city-stats"><div><b>'+count.toLocaleString("en-IN")+'</b><span>mapped points</span></div><div><b>'+named.toLocaleString("en-IN")+'</b><span>with a name tag</span></div><div><b>'+operators.length.toLocaleString("en-IN")+'</b><span>operator/brand labels shown</span></div><div><b>'+power.toLocaleString("en-IN")+'</b><span>with power details tagged</span></div></div>',
  '<h3 id="ev-city-connectors">Connector details</h3><p>'+(connectors.length?connectors.map(esc).join(", "):"Connector tags are not available for this city snapshot. Confirm the connector with the operator before travelling.")+'</p>',
  operators.length?'<h3 id="ev-city-operators">Operator or brand labels in mapped records</h3><ul>'+htmlList(operators)+'</ul>':'',
  areas.length?'<h3 id="ev-city-areas">Areas represented by address tags</h3><p>'+areas.map(esc).join(", ")+'</p>':'<p>Street and neighbourhood tags are incomplete in this snapshot. Use the map pin and confirm the exact address with the operator.</p>',
  names.length?'<h3 id="ev-city-named">Named locations found in source data</h3><ul>'+names.map(function(p){return "<li>"+esc(p.name)+(p.operator?" — "+esc(p.operator):"")+"</li>";}).join("")+'</ul>':'',
  '<h3 id="ev-city-use">How to use this city map</h3><ol><li>Search by locality, station name or operator where those details are recorded.</li><li>Filter by connector or kW only when that specification is present in source data.</li><li>Open a pin to inspect its recorded operator, connector, hours and fee details where available.</li><li>Confirm current status, access and pricing with the operator before making a dedicated trip.</li></ol>',
  '<p class="ev-data-note">Source: OpenStreetMap contributors, ODbL. '+(citySnapshotDate?"Last successful city refresh: "+esc(citySnapshotDate)+".":"Refresh date not available.")+(citySnapshotStale?" This area is using its last-good snapshot because the latest refresh failed.":"")+' Blank fields mean “not recorded”, not “not supported”.</p>',
  '</section>'
 ];
 return parts.join("\n");
}

// Update the homepage title/description, city directory and data note without deleting
// existing feature blocks, map controls, search controls, or guide content.
const homePath=path.join(ROOT,"index.html");
let home=await readFile(homePath,"utf8");
home=home.replace(/<title>[^<]*<\/title>/i,'<title>EV Chargers Near Me — Global EV Charging Map</title>');
home=home.replace(/<meta name="description" content="[^"]*">/i,'<meta name="description" content="Find EV charging stations across '+countryCount+' country pilots and '+TARGETS.length+' target city areas. Explore source-backed charger locations, recorded connector and power details, and confirm live availability with each operator.">');
home=home.replace(/<meta property="og:title" content="[^"]*">/i,'<meta property="og:title" content="EV Chargers Near Me — Global EV Charging Map">');
home=home.replace(/<meta property="og:description" content="[^"]*">/i,'<meta property="og:description" content="Search mapped EV charging locations in selected cities across '+countryCount+' country pilots. Connector and power details appear only when recorded.">');
home=home.replace(/"description":"[^"]*"/,'"description":"Global OpenStreetMap-based EV charging directory with source-backed pilot coverage in '+countryCount+' countries and '+TARGETS.length+' city areas."');
home=home.replace(/<p>Every mapped charger on one map[^<]*<\/p>/,'<p>Explore EV charging locations in selected cities across '+countryCount+' countries. Search by city, locality or operator, check recorded connector and power details, plan a route and submit corrections for review. This directory is not a live charger-status feed.</p>');
home=home.replace('Live maps and area-wise guides for 15 Indian cities:','Browse '+TARGETS.length+' target city areas across '+countryCount+' countries; '+populatedCityCount+' currently contain mapped charging points.');
const cityLinks=cityRows.map(function(c){
 const suffix=c.count?" — "+c.count.toLocaleString("en-IN")+" mapped":" — coverage pending";
 return '<a href="/'+c.slug+'/"><b>'+esc(c.name)+'</b><span>'+suffix+'</span><small>'+esc(c.country)+'</small></a>';
}).join("");
const cityBlock='<label class="ev-city-search">Find a city map<input type="search" id="city-directory-search" placeholder="Search city, state or country" aria-label="Search EV charging city maps by city, state or country"></label><div class="cities ev-cities" data-city-directory>'+cityLinks+'</div>';
home=home.replace(/<div class="cities">[\s\S]*?<\/div>/,cityBlock);
const aboutText='<p>The directory targets '+TARGETS.length+' city areas; the current OpenStreetMap snapshot contains mapped points in '+populatedCityCount+' of them. Map points are a community-maintained snapshot, not a live charger-health feed. Connector, power, hours and fee details appear only when present in source tags. Missing fields mean “not recorded”, not “not available”. Report a correction or missing charger using the map button; public submissions remain pending until reviewed.</p>';
home=home.replace(/<div id="block-about-this-data"[\s\S]*?<\/div>\s*<!-- \/BLOCK:CARD-about-this-data -->/,'<div id="block-about-this-data" class="card"><h2 id="block-about-this-data-h2">📊 About this data</h2>'+aboutText+'</div>\n<!-- /BLOCK:CARD-about-this-data -->');
const stats=NATIONAL.metrics||[];
const fmt=function(n){return Number(n).toLocaleString("en-IN");};
const statsBlock='<section class="card ev-national-context" id="india-charging-context"><h2>India EV charging infrastructure — government-reported figures</h2><p>These national figures provide context; they are not a live count of map pins or working chargers.</p><div class="ev-national-grid">'+stats.map(function(x){return '<div class="ev-national-stat"><b>'+fmt(x.value)+'</b><span>'+esc(x.label)+'</span><small>As of '+esc(x.as_of)+' · '+esc(x.unit)+'</small></div>';}).join("")+'</div><p class="ev-data-note">Source: Ministry of Heavy Industries / Press Information Bureau, dated releases. A public charging-station location and an installed charger unit are different measures. The fast-charger station count is a subset of the public-station total.</p></section>';
if(!home.includes('id="india-charging-context"'))home=home.replace(/<!-- BLOCK:CARD-popular-guides -->/,statsBlock+'\n<!-- BLOCK:CARD-popular-guides -->');
const cityCollectionSchema={"@context":"https://schema.org","@type":"CollectionPage","name":"Global EV charging map — "+populatedCityCount+" cities across "+countryCount+" countries","description":"Browse source-backed EV charging points across selected cities in multiple country pilots. Coverage expands as fresh data becomes available.","url":"https://evchargersnearme.pages.dev/","mainEntity":{"@type":"ItemList","numberOfItems":indexableCityRows.length,"itemListElement":indexableCityRows.map(function(c,i){return {"@type":"ListItem","position":i+1,"name":c.name+" EV charging map in "+c.country,"url":"https://evchargersnearme.pages.dev/"+c.slug+"/"};})}};
if(!home.includes('"@type":"CollectionPage"'))home=home.replace(/<\/head>/i,'<script type="application/ld+json">'+JSON.stringify(cityCollectionSchema).replace(/</g,"\\u003c")+'</script>\n</head>');
const htmlSitemapPath=path.join(PUBLIC,"sitemap","index.html");
try{
 let htmlSitemap=await readFile(htmlSitemapPath,"utf8");
 const sitemapCityLinks=indexableCityRows.map(function(c){return '<li><a href="/'+c.slug+'/">'+esc(c.name)+' EV charging map, '+esc(c.country)+' ('+c.count.toLocaleString("en-IN")+' mapped)</a></li>';}).join("\n");
 htmlSitemap=htmlSitemap.replace("<!-- GENERATED:INDEXABLE-CITIES -->",sitemapCityLinks);
 await writeFile(htmlSitemapPath,htmlSitemap,"utf8");
}catch(error){throw new Error("Could not generate HTML sitemap: "+error.message);}
const guideLinks='<a href="/guides/60kw-ev-charger-near-me/" class="btns">60 kW EV chargers near me</a><a href="/guides/ac-charging-station-near-me/" class="btns">AC charging stations near me</a><a href="/stations/" class="btns">Browse the full station directory</a>';
home=home.replace(/<div class="guidebar">/, '<div class="guidebar">'+guideLinks);
home=injectCityConfig(home);
if(!home.includes("city-directory.js"))home=home.replace(/<\/body>/i,'<script src="/city-directory.js" defer></script>\n</body>');
await writeFile(homePath,home,"utf8");

// Keep existing city URLs. Add a unique, data-backed city block to each old page.
let legacyCityPages=0;
for(const city of TARGETS){
 const source=path.join(ROOT,city.slug,"index.html");
 try{
  await stat(source);
  const target=path.join(PUBLIC,city.slug,"index.html");
  let html=await readFile(target,"utf8");
  const features=JSON.parse(await readFile(path.join(ROOT,"data",city.slug+".json"),"utf8").catch(function(){return '{"features":[]}';})).features||[];
  const cityCount=features.length.toLocaleString("en-IN");
  html=html.replace(/(<span\b[^>]*id=["']citycount["'][^>]*>)[\s\S]*?(<\/span>)/i,"$1"+cityCount+"$2");
  if(features.length<5){
   if(/<meta\s+name=["']robots["'][^>]*>/i.test(html))html=html.replace(/<meta\s+name=["']robots["'][^>]*>/i,'<meta name="robots" content="noindex,follow">');
   else html=html.replace(/<head>/i,'<head>\n<meta name="robots" content="noindex,follow">');
  }
  const cityPageUrl="https://evchargersnearme.pages.dev/"+city.slug+"/";
  const cityPageTitle="EV Charging Stations in "+city.name+", "+(city.country||"India")+" — Map & Directions";
  const cityPageDescription="Explore "+features.length.toLocaleString("en-IN")+" mapped EV charging points in "+city.name+", "+(city.country||"India")+". Check recorded connector and power details, and confirm current status with the operator.";
  if(!html.includes('"@type":"BreadcrumbList"')){
   const pageSchema={"@context":"https://schema.org","@type":"WebPage","name":cityPageTitle,"description":cityPageDescription,"url":cityPageUrl,"inLanguage":city.country_code==="GB"?"en-GB":city.country_code==="US"?"en-US":city.country_code==="AU"?"en-AU":city.country_code==="CA"?"en-CA":city.country_code==="IN"?"en-IN":"en","isPartOf":{"@type":"WebSite","name":"EV Chargers Near Me","url":"https://evchargersnearme.pages.dev/"}};
   const breadcrumbSchema={"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Home","item":"https://evchargersnearme.pages.dev/"},{"@type":"ListItem","position":2,"name":city.name+" EV charging stations","item":cityPageUrl}]};
   const schemas=[pageSchema,breadcrumbSchema].map(function(v){return '<script type="application/ld+json">'+JSON.stringify(v).replace(/</g,"\\u003c")+'</script>';}).join("\n");
   html=html.replace(/<\/head>/i,schemas+"\n</head>");
  }
   if(!html.includes('id="ev-city-data"'))html=html.replace(/<\/body>/i,makeCityData(city,features)+"\n</body>");
  html=injectCityConfig(html);
  await writeFile(target,html,"utf8");
  legacyCityPages++;
 }catch{}
}
let css="";
try{css=await readFile(path.join(PUBLIC,"theme.css"),"utf8");}catch{}
css += "\n.ev-city-data{margin:28px auto;max-width:1080px;padding:22px}.ev-city-data h2{font-size:1.4rem;margin:0 0 10px}.ev-city-data h3{font-size:1rem;margin:18px 0 7px}.ev-city-data p,.ev-city-data li{line-height:1.7}.ev-city-stats,.ev-national-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:18px 0}.ev-city-stats>div,.ev-national-stat{padding:12px;border:1px solid var(--line);border-radius:12px;display:flex;flex-direction:column}.ev-city-stats b,.ev-national-stat b{font-size:1.35rem;font-variant-numeric:tabular-nums}.ev-city-stats span,.ev-national-stat span,.ev-national-stat small,.ev-data-note{font-size:.78rem;color:var(--muted)}.ev-cities{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:8px}.ev-cities a{padding:8px 10px;border:1px solid var(--line);border-radius:9px;text-decoration:none}.ev-cities a:hover{border-color:var(--ac)}@media(max-width:680px){.ev-city-stats,.ev-national-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}\n";
await writeFile(path.join(PUBLIC,"theme.css"),css,"utf8");
console.log(JSON.stringify({
 prepared:true,targetCities:TARGETS.length,legacyCityPages:legacyCityPages,
 astroCityPages:TARGETS.length-legacyCityPages,totalOsmFeatures:totalOsmFeatures,
 citiesWithPoints:populatedCityCount,indexableCityCount:indexableCityRows.length,publicAssetsPreserved:true
}));
