const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8'),enh=fs.readFileSync('enhancements.js','utf8');
for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))if(m[1].trim())new vm.Script(m[1]);
new vm.Script(enh);
const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
function extract(name,source){const start=source.indexOf('function '+name+'(');assert(start>=0);let opening=source.indexOf('{',start),depth=1,i=opening+1,quote=null;for(;depth;i++){const c=source[i];if(quote){if(c==='\\'){i++;continue}if(c===quote)quote=null;continue}if(c==='"'||c==="'"||c==='`'){quote=c;continue}if(c==='{')depth++;if(c==='}')depth--}return source.slice(start,i)}
const context=vm.createContext({});vm.runInContext(extract('measure',script)+extract('parseCSV',script)+extract('validPoints',enh),context);
const area={type:'area',points:[[400000,300000],[400100,300000],[400100,300050],[400000,300050]]};
assert.equal(context.measure(area),5000);assert.equal(context.measure({...area,points:[...area.points].reverse()}),5000);
assert.equal(context.measure({type:'line',points:[[400000,300000],[400003,300004],[400006,300008]]}),10);
assert.equal(context.validPoints([[400000,300000],[400100,300000],[400000,300100]],'area'),true);
assert.equal(context.validPoints([[NaN,300000]],'point'),false);assert.equal(context.validPoints([[-1,300000]],'point'),false);
const rows=context.parseCSV('Name,Easting,Northing\r\n"Control, 1",400000,300000\r\n"Point ""B""",400003,300004');
assert.equal(rows[1][0],'Control, 1');assert.equal(rows[2][0],'Point "B"');
assert(enh.includes('x:a[4]-a[0]/2,y:a[5]-a[3]/2'));assert(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon/.test(script+enh));
console.log('PASS: JS syntax; BNG area/length; CSV quotes/CRLF; coordinate validation; TFW centre offset; no upload APIs');

const production=fs.readFileSync('survey-production.js','utf8');
vm.runInContext(production,context);
const saved=context.normalizeSurveyDetails({type:'aerial',reviewStatus:'Reviewed',reviewer:'Reviewer'});
assert.equal(saved.type,'aerial');
assert.equal(saved.reviewer,'Reviewer');
assert.equal(context.normalizeSurveyDetails({type:'aerial'},true).type,'training');
assert.equal(context.normalizeSurveyDetails(null).reviewStatus,'Draft');
assert.equal(context.scheduleCsv([['=1+1','Quoted "name"',12.5],['  @SUM(1)',0,'Normal']]),
  '"\'=1+1","Quoted ""name""","12.5"\r\n"\'  @SUM(1)","0","Normal"');
const members=[{...area,kind:'Park'},{...area,kind:'Park'},{type:'line',kind:'Hedge',points:[[0,0],[0,4]]},{type:'point',points:[[0,0]]}];
const quantities=context.groupMeasurements(members,context.measure);
assert.equal(quantities.area,10000);
assert.equal(quantities.line,4);
assert.equal(quantities.points,1);
const totals=context.classifyMeasurements(members.slice(0,3),context.measure,{
  eligible:()=>true,polygon:f=>f.points,
  clipper:{union:(...polys)=>{assert.equal(polys.length,2);return polys[0]},intersection:(union,extent)=>extent},
  area:polygon=>context.measure({type:'area',points:polygon}),
  extent:[[400000,300000],[400060,300000],[400060,300050],[400000,300050]]
});
assert.equal(totals[0].kind,'Hedge');
assert.equal(totals[0].unique,null);
assert.equal(totals[1].area,10000);
assert.equal(totals[1].unique,3000);
for(const source of fs.readFileSync('index.html','utf8').matchAll(/<(?:script src|link rel="stylesheet" href)="([^"]+)"/g)) {
  if(!source[1].startsWith('https://'))assert(fs.existsSync(source[1].split('?')[0]),'Missing '+source[1]);
}
console.log('PASS: survey metadata defaults and training status; CSV structure and formula escaping; mixed quantities; union/clip aggregation contract; local asset references');
assert.equal(context.isSimpleRing(area.points),true);
assert.equal(context.isSimpleRing([...area.points,area.points[0]]),true);
assert.equal(context.isSimpleRing([[0,0],[5,5],[2,5],[5,0]]),false);
assert.equal(context.isSimpleRing([[0,0],[5,0],[2,0],[5,5],[0,5]]),false);
assert.equal(context.isSimpleRing([[0,0],[5,0],[5,5],[0,5],[5,0]]),false);
console.log('PASS: simple-ring validation rejects crossings, backtracking and repeated vertices');
