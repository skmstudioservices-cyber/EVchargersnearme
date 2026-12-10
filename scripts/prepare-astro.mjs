import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const ROOT=process.cwd();
const PUBLIC=path.join(ROOT,"astro-public");
const TARGETS=JSON.parse(await readFile(path.join(ROOT,"data/city-targets.json"),"utf8")).cities;
const MANIFEST=JSON.parse(await readFile(path.join(ROOT,"data/manifest.json"),"utf8").catch(function(){return '{"cities":{},"total_features":0}';}));
const CITIES=MANIFEST.cities||{};
if(!Array.isArray(TARGETS)||TARGETS.length<43)throw new Error("Expected at least 43 city targets.");

await rm(PUBLIC,{recursive:true,force:true});
await mkdir(PUBLIC,{recursive:true});
const ignoreDirs=new Set([".git",".github","node_modules","dist","astro-public",".astro","src","scripts","supabase","coverage","tests",".vercel"]);
// The production XML sitemap is rebuilt from final, indexable Astro HTML in scripts/postbuild.mjs.
// Do not copy the old hand-maintained URL snapshot into the public build.
const ignoreFiles=new Set(["index.html","package.json","package-lock.json","pnpm-lock.yaml","yarn.lock","astro.config.mjs",".nvmrc",".node-version",".gitignore","README.md","STRUCTURE.md","BLOCKS.md","sitemap.xml"]);

const CITY_SLUGS=new Set(TARGETS.map(city=>city.slug));
const STATIC_ROUTE_SLUGS=new Set(["about","digipin","privacy","sitemap","stations","guides","for-operators"]);
const KEYWORD_ARCHIVE=path.join(ROOT,"src","data","legacy-keywords");
const archiveFiles=(await readdir(KEYWORD_ARCHIVE)).filter(name=>/^part-\d+\.json$/.test(name)).sort();
if(archiveFiles.length!==9)throw new Error("Expected nine archived keyword-content bundles; found "+archiveFiles.length+".");
const archivedKeywordPages=[];
for(const filename of archiveFiles){
 const bundle=JSON.parse(await readFile(path.join(KEYWORD_ARCHIVE,filename),"utf8"));
 if(!Array.isArray(bundle.pages)||!bundle.pages.length)throw new Error("Invalid keyword archive: "+filename);
 archivedKeywordPages.push(...bundle.pages);
}
const legacyKeywordSlugs=archivedKeywordPages.map(page=>String(page.slug||""));
if(legacyKeywordSlugs.length!==126||legacyKeywordSlugs.some(slug=>!slug))throw new Error("Expected 126 complete legacy keyword records; found "+legacyKeywordSlugs.length+".");
if(new Set(legacyKeywordSlugs).size!==legacyKeywordSlugs.length)throw new Error("Duplicate slug in archived keyword content.");
const DYNAMIC_PAGE_SLUGS=new Set([...CITY_SLUGS,...legacyKeywordSlugs,...STATIC_ROUTE_SLUGS]);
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

function slugTitle(slug){
 return slug.split("-").map(s=>s?s[0].toUpperCase()+s.slice(1):"").join(" ");
}
function normaliseText(value){
 return String(value||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
}
const keywordPages=[];
// Slugs that _redirects 301s away never become indexable pages, so they must
// never appear in an internal-link list either (a link to a 301 is a defect).
const redirectPaths=new Set();
{
 const text=await readFile(path.join(ROOT,"_redirects"),"utf8").catch(function(){return "";});
 for(const line of text.split(/\r?\n/)){
  const t=line.trim();
  if(!t||t.startsWith("#"))continue;
  const p=t.split(/\s+/)[0];
  if(p)redirectPaths.add(p.replace(/\/$/,""));
 }
}
const usedTitles=new Set();
const contentSignatures=new Map();
for(const page of archivedKeywordPages){
 const slug=String(page.slug);
 const title=String(page.title||page.h1||slugTitle(slug)+" | EV Chargers Near Me");
 const description=String(page.description||page.intro||"").trim();
 const sections=Array.isArray(page.sections)?page.sections:[];
 const faqs=Array.isArray(page.faqs)?page.faqs:[];
 const relatedLinks=Array.isArray(page.relatedLinks)?page.relatedLinks:[];
 const intro=String(page.intro||description);
 const quickAnswer=String(page.quickAnswer||"");
 const wordSource=[intro,quickAnswer,...sections.flatMap(section=>[section.heading,section.body,...(section.points||[])]),...faqs.flatMap(faq=>[faq.q,faq.a])].join(" ");
 const wordCount=(wordSource.match(/\b[\p{L}\p{N}]+\b/gu)||[]).length;
 const signature=normaliseText(wordSource).slice(0,6000);
 const duplicateOf=signature.length>100?contentSignatures.get(signature):null;
 if(signature.length>100&&!duplicateOf)contentSignatures.set(signature,slug);
 let uniqueTitle=title;
 if(usedTitles.has(uniqueTitle))uniqueTitle=title+" — "+slugTitle(slug);
 while(usedTitles.has(uniqueTitle))uniqueTitle+=" · "+slug;
 usedTitles.add(uniqueTitle);
 const cleanDescription=description.length>180?description.slice(0,177).replace(/\s+\S*$/,"")+"…":description;
 keywordPages.push({
  ...page,slug,title:uniqueTitle,description:cleanDescription,intro,quickAnswer,sections,faqs,relatedLinks,
  wordCount,noindex:wordCount<80||sections.length<2||Boolean(duplicateOf),duplicateOf:duplicateOf||null,
  redirected:redirectPaths.has("/"+slug)
 });
}
await mkdir(path.join(ROOT,"src","data"),{recursive:true});
await writeFile(path.join(ROOT,"src","data","keyword-pages.generated.json"),JSON.stringify({
 generated:new Date().toISOString(),source:"src/data/legacy-keywords",count:keywordPages.length,
 indexableCount:keywordPages.filter(page=>!page.noindex).length,
 duplicateCount:keywordPages.filter(page=>page.duplicateOf).length,pages:keywordPages
}),"utf8");
if(keywordPages.length!==126)throw new Error("Keyword archive build count mismatch: "+keywordPages.length+".");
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

console.log(JSON.stringify({
 prepared:true,
 keywordPages:keywordPages.length,
 targetCities:TARGETS.length,
 targetCountries:countryCount,
 citiesWithPoints:populatedCityCount,
 indexableCities:indexableCityRows.length,
 osmPoints:totalOsmFeatures,
 geojson:"PASS",
 cityConfig:"PASS",
 staticHtmlTemplates:"Astro-owned"
}));
