const {chromium}=require('playwright'),fs=require('fs');const N=process.env.MAP==='north'?'-north':'',M=JSON.parse(fs.readFileSync(__dirname+`/map${N}.json`));
const [part,of,only]=[+process.argv[2]||0,+process.argv[3]||1,process.argv[4]];
(async()=>{const b=await chromium.launch(),p=await b.newPage({viewport:{width:1920,height:1080}});await p.goto('file://'+__dirname+'/map.html');await p.evaluate(s=>{const b=document.getElementById('b');b.src=s},`base${N}.jpg`);await p.evaluate(()=>Promise.all([...[400,500,600,700].map(w=>document.fonts.load(w+' 20px Inter')),...[...document.images].map(i=>i.decode())]));
fs.mkdirSync(__dirname+'/map',{recursive:true});const {P,...m}=M;await p.evaluate(m=>{window.M=m},m);let i=0;
for(const a of P){if(only?!only.split(',').includes(a.slug):(i++%of)!=part)continue;const r=[];for(const [W,H,s] of [[1920,1080,''],[1080,1350,'-m']]){await p.setViewportSize({width:W,height:H});r.push(await p.evaluate(([a,W,H])=>draw(window.M,a,W,H),[a,W,H]));await p.screenshot({path:`${__dirname}/map/${a.slug}${s}.jpg`,type:'jpeg',quality:92})}
if(r.some(q=>q[1]<3))console.log(a.slug,JSON.stringify(r))}
await b.close()})();
