const {chromium}=require('playwright'),fs=require('fs');const S=JSON.parse(fs.readFileSync(__dirname+'/sheet.json'));const [part,of,only]=[+process.argv[2]||0,+process.argv[3]||1,process.argv[4]];
(async()=>{const b=await chromium.launch(),p=await b.newPage({viewport:{width:1920,height:1080}});await p.goto('file://'+__dirname+'/sheet.html');await p.evaluate(()=>Promise.all([400,600].map(w=>document.fonts.load(w+' 20px Inter'))));fs.mkdirSync(__dirname+'/sheet',{recursive:true});let i=0;
for(const s of S){if(only?!only.split(',').includes(s.slug+':'+s.k):(i++%of)!=part)continue;if(!fs.existsSync(`${__dirname}/../home3d/png/${s.img}.png`))continue;await p.evaluate(s=>draw(s),s);await p.screenshot({path:`${__dirname}/sheet/${s.slug}-${s.k}.jpg`,type:'jpeg',quality:92})}
await b.close()})();
