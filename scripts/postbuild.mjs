import { readdir, readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT=process.cwd(),DIST=path.join(ROOT,"dist");
const ORIGIN="https://evchargersnearme.pages.dev";
const targets=JSON.parse(await readFile(path.join(ROOT,"data/city-targets.json"),"utf8")).cities;
async function exists(file){try{await access(file);return true;}catch{return false;}}
async function walk(dir){
 const out=[];
 for(const item of await readdir(dir,{withFileTypes:true})){
  const f=path.join(dir,item.name);
  if(item.isDirectory())out.push(...await walk(f));else if(item.isFile())out.push(f);
 }
 return out;
}
function urlPath(rel){
 const p=rel.split(path.sep).join("/");
 if(p==="index.html")return "/";
 if(p.endsWith("/index.html"))return "/"+p.slice(0,-10);
 return "/"+p;
}
function xml(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");}
function isNoindex(html){return /<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(html);}
function isRedirected(p,txt){
 return txt.split(/\r?\n/).some(function(line){
  const fields=line.trim().split(/\s+/);
  if(!fields[0]||fields[0].startsWith("#"))return false;
  return fields[0]===p || fields[0]===p.replace(/\/$/,"");
 });
}
const required=[
 "index.html","mapapp.js","site.js","feedback.js","report.js","pwa.js","city-config.js","city-directory.js","data/india-ev-chargers.geojson",
 "theme.css","manifest.webmanifest","data/city-targets.json","data/manifest.json","stations/index.html","data/stations.json",
 "guides/60kw-ev-charger-near-me/index.html","guides/ac-charging-station-near-me/index.html"
];
for(const item of required)if(!await exists(path.join(DIST,item)))throw new Error("Missing build output: "+item);
const home=await readFile(path.join(DIST,"index.html"),"utf8");
for(const marker of ['id="map"','id="count"','id="q"','id="locbtn"','id="filters"','id="addbtn"','id="addhint"','src="/mapapp.js"','src="/site.js"','src="/report.js"']){
 if(!home.includes(marker))throw new Error("Existing map UI regressed: "+marker);
}
if(!home.includes('src="/city-config.js"'))throw new Error("Homepage missing city configuration.");

const homepageTitle=home.match(/<title>([\s\S]*?)<\/title>/i)?.[1]||"";
if(!homepageTitle.includes("EV Charging Stations Near Me"))throw new Error("Homepage title does not target the global EV charging station query.");
if(home.includes("Live maps and area-wise guides for 15 Indian cities:"))throw new Error("Homepage still claims the outdated 15-city coverage.");
const jsonLdBlocks=[...home.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
if(!jsonLdBlocks.length)throw new Error("Homepage is missing JSON-LD structured data.");
for(const block of jsonLdBlocks){try{JSON.parse(block[1]);}catch(error){throw new Error("Invalid homepage JSON-LD: "+error.message);}}

const packageJson=JSON.parse(await readFile(path.join(ROOT,"package.json"),"utf8"));
if(packageJson.devDependencies?.tailwindcss!=="4.3.5"||packageJson.devDependencies?.["@tailwindcss/vite"]!=="4.3.5")throw new Error("Tailwind CSS 4 and its Vite integration must be pinned at the approved versions.");
const astroConfig=await readFile(path.join(ROOT,"astro.config.mjs"),"utf8");
if(!astroConfig.includes("@tailwindcss/vite")||!astroConfig.includes("tailwindcss()"))throw new Error("Astro is not configured with the Tailwind Vite plugin.");
const emittedCss=(await walk(DIST)).filter((file)=>file.endsWith(".css"));
const cssText=(await Promise.all(emittedCss.map((file)=>readFile(file,"utf8")))).join("\\n");
if(!cssText.includes("--color-ev-accent")||!cssText.includes(".flex"))throw new Error("Tailwind CSS theme tokens or utilities were not emitted.");

const stationPage=await readFile(path.join(DIST,"stations/index.html"),"utf8");
if(!stationPage.includes('<link rel="canonical" href="'+ORIGIN+'/stations/">'))throw new Error("Station directory canonical URL is incorrect.");
if(stationPage.includes("myevchargersnearme.pages.dev"))throw new Error("Station directory still references the obsolete site host.");
if(!stationPage.includes("const escapeHtml =")||!stationPage.includes("escapeHtml(s.address)")||!stationPage.includes("escapeHtml(name)"))throw new Error("Station directory is missing safe escaping for untrusted OSM fields.");
if(!stationPage.includes("Data source: OpenStreetMap-derived station snapshot"))throw new Error("Station directory is missing its source and freshness disclosure.");
const inlineStationScript=stationPage.match(/<script>([\s\S]*?)<\/script>/i)?.[1]||"";
if(!inlineStationScript)throw new Error("Station directory inline script is missing.");
const stationScriptCheck=spawnSync(process.execPath,["--check","-"],{input:inlineStationScript,encoding:"utf8"});
if(stationScriptCheck.status!==0)throw new Error("Station directory JavaScript syntax failed: "+(stationScriptCheck.stderr||stationScriptCheck.stdout));
const stationData=JSON.parse(await readFile(path.join(DIST,"data/stations.json"),"utf8"));
if(!Array.isArray(stationData.stations)||stationData.count!==stationData.stations.length)throw new Error("Station directory data count does not match its records.");
if(!stationPage.includes("encodeURIComponent(s.id)"))throw new Error("Station directory cards do not link to station detail pages.");
let stationDetailPages=0;
for(const station of stationData.stations){
 const detailPath=path.join(DIST,"stations",station.id,"index.html");
 if(!await exists(detailPath))throw new Error("Missing station detail page: "+station.id);
 const detailHtml=await readFile(detailPath,"utf8");
 const detailJsonLd=[...detailHtml.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
 if(detailJsonLd.length<2)throw new Error("Station detail page is missing structured data: "+station.id);
 for(const block of detailJsonLd){try{JSON.parse(block[1]);}catch(error){throw new Error("Invalid station detail JSON-LD for "+station.id+": "+error.message);}}
 const meaningfulFields=["operator","connectors","power_kw","address","access","hours","amenities","price"].filter((key)=>String(station[key]||"").trim()).length;
 if(meaningfulFields<2&&!isNoindex(detailHtml))throw new Error("Thin station detail page must be noindex: "+station.id);
 if(!detailHtml.includes('<link rel="canonical" href="'+ORIGIN+"/stations/"+encodeURIComponent(station.id)+'/">'))throw new Error("Incorrect station detail canonical: "+station.id);
 stationDetailPages++;
}

let totalPoints=0,covered=0,empty=0;
for(const city of targets){
 const data=JSON.parse(await readFile(path.join(DIST,"data",city.slug+".json"),"utf8"));
 if(data.type!=="FeatureCollection"||!Array.isArray(data.features))throw new Error("Invalid GeoJSON: "+city.slug);
 totalPoints+=data.features.length;
 if(data.features.length)covered++;else empty++;
}
if(targets.length<43)throw new Error("Expected at least 43 target cities.");

const countryCount=new Set(targets.map(city=>city.country_slug||"india")).size;
if(!home.includes("global directory")||!home.includes("Explore EV charging by city")||!home.includes("current snapshot"))throw new Error("Homepage global country/city coverage section is missing or stale.");
const cityConfigText=await readFile(path.join(DIST,"city-config.js"),"utf8");
const metaMatch=cityConfigText.match(/window\.EV_DATASET_META=(\{[\s\S]*?\});/);
if(!metaMatch)throw new Error("Generated city configuration is missing dataset metadata.");
const datasetMeta=JSON.parse(metaMatch[1]);
if(datasetMeta.total_features!==totalPoints||datasetMeta.city_count_with_points!==covered||datasetMeta.target_city_count!==targets.length)throw new Error("Generated city dataset counters do not match the GeoJSON files.");
for(const city of targets){
 const cityData=JSON.parse(await readFile(path.join(DIST,"data",city.slug+".json"),"utf8"));
 const cityHtmlPath=path.join(DIST,city.slug,"index.html");
 if(await exists(cityHtmlPath)){
  const cityHtml=await readFile(cityHtmlPath,"utf8");
  const countMatch=cityHtml.match(/<span\b[^>]*id=["']citycount["'][^>]*>([\s\S]*?)<\/span>/i);
  if(countMatch){
   const rendered=Number(countMatch[1].replace(/[^0-9]/g,""));
   if(rendered!==cityData.features.length)throw new Error("City count mismatch on /"+city.slug+"/: "+rendered+" vs "+cityData.features.length);
  }
  if(cityData.features.length<5&&!isNoindex(cityHtml))throw new Error("Sparse legacy city page must be noindex: /"+city.slug+"/");
 }
}

const indiaCombined=JSON.parse(await readFile(path.join(DIST,"data/india-ev-chargers.geojson"),"utf8"));
const globalCombined=JSON.parse(await readFile(path.join(DIST,"data/global-ev-chargers.geojson"),"utf8"));
if(indiaCombined.type!=="FeatureCollection"||!Array.isArray(indiaCombined.features))throw new Error("India EV charger GeoJSON is invalid.");
if(globalCombined.type!=="FeatureCollection"||!Array.isArray(globalCombined.features))throw new Error("Global EV charger GeoJSON is invalid.");
const indiaTotal=targets.filter(city=>(city.country_code||"IN")==="IN").reduce((sum,city)=>sum+JSON.parse(await readFile(path.join(DIST,"data",city.slug+".json"),"utf8")).features.length,0);
if(indiaCombined.features.length!==indiaTotal)throw new Error("India GeoJSON count does not match India city layers.");
if(globalCombined.features.length!==totalPoints)throw new Error("Global GeoJSON count does not match all city layers.");
const citySlugSet=new Set(targets.map(function(city){return city.slug;}));
if(globalCombined.features.some(function(feature){return !feature.properties||!citySlugSet.has(feature.properties._city);}))throw new Error("Global GeoJSON has a missing or unknown city key.");
const countryCodes=new Set(globalCombined.features.map(feature=>feature.properties._country_code).filter(Boolean));
if(countryCodes.size>0&&countryCodes.size!==new Set(targets.map(city=>city.country_code||"IN")).size)throw new Error("Global GeoJSON country attribution is incomplete.");

const redirects=await readFile(path.join(DIST,"_redirects"),"utf8").catch(function(){return "";});
const htmlFiles=(await walk(DIST)).filter(function(f){return f.toLowerCase().endsWith(".html");});
const urls=[],seen=new Set();
let canonicalAdded=0,omittedNoindex=0,omittedRedirect=0,omittedInvalid=0;
for(const file of htmlFiles){
 const rel=path.relative(DIST,file),p=urlPath(rel);
 if(p==="/404.html"||p==="/sitemap.xml")continue;
 if(isRedirected(p,redirects)){omittedRedirect++;continue;}
 let html=await readFile(file,"utf8");
 if(isNoindex(html)){omittedNoindex++;continue;}
 const hasTitle=/<title\b[^>]*>[\s\S]*?<\/title>/i.test(html);
 const hasH1=/<h1\b/i.test(html);
 const hasDesc=/<meta\b[^>]*name=["']description["']/i.test(html);
 if(!hasTitle||!hasH1||!hasDesc){omittedInvalid++;continue;}
 const canonical=ORIGIN+p;
 if(!/<link\b[^>]*rel=["']canonical["']/i.test(html)){
  html=html.replace(/<\/head>/i,'<link rel="canonical" href="'+canonical+'">\n</head>');
  await writeFile(file,html,"utf8");canonicalAdded++;
 }
 if(seen.has(canonical))throw new Error("Duplicate sitemap URL: "+canonical);
 seen.add(canonical);urls.push(canonical);
}
const must=[ORIGIN+"/",ORIGIN+"/guides/",ORIGIN+"/guides/60kw-ev-charger-near-me/",ORIGIN+"/guides/ac-charging-station-near-me/"];
for(const u of must)if(!seen.has(u))throw new Error("Required URL absent from indexable sitemap: "+u);
const sitemap='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
 urls.sort().map(function(u){return "  <url><loc>"+xml(u)+"</loc></url>";}).join("\n")+"\n</urlset>\n";
await writeFile(path.join(DIST,"sitemap.xml"),sitemap,"utf8");
let robots=await readFile(path.join(DIST,"robots.txt"),"utf8").catch(function(){return "User-agent: *\nAllow: /\n";});
robots=robots.replace(/^Sitemap:\s*.*$/gmi,"").trimEnd()+"\nSitemap: "+ORIGIN+"/sitemap.xml\n";
await writeFile(path.join(DIST,"robots.txt"),robots,"utf8");
for(const name of ["mapapp.js","site.js","feedback.js","report.js","pwa.js","city-config.js","city-directory.js","theme.js","kwmap.js"]){
 const file=path.join(DIST,name);
 if(await exists(file)){
  const result=spawnSync(process.execPath,["--check",file],{encoding:"utf8"});
  if(result.status!==0)throw new Error("JavaScript syntax check failed: "+name+" "+(result.stderr||result.stdout));
 }
}
JSON.parse(await readFile(path.join(DIST,"manifest.webmanifest"),"utf8"));
const newCitySlugs=targets.filter(function(c){return !["delhi","mumbai","bengaluru","hyderabad","chennai","kolkata","pune","ahmedabad","jaipur","lucknow","surat","indore","chandigarh","bhopal","nagpur"].includes(c.slug);});
const generatedCityPages=newCitySlugs.filter(function(c){return urls.includes(ORIGIN+"/"+c.slug+"/");}).length;
console.log(JSON.stringify({
 build:"PASS",astro:"7.4.13",htmlFiles:htmlFiles.length,indexableSitemapUrls:urls.length,stationDetailPages,
 duplicates:0,offHost:0,canonicalAdded,omittedNoindex,omittedRedirect,omittedInvalid,
 targetCities:targets.length,citiesWithPoints:covered,emptyCityLayers:empty,
 geoJsonPoints:totalPoints,generatedCityPages,coreMapUI:"PASS",JS:"PASS",PWA:"PASS"
}));
