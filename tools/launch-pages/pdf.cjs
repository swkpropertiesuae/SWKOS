const {chromium}=require('playwright');const fs=require('fs');const {execFileSync}=require('child_process');const O=process.env.LAUNCH_DIR+'/out/';
(async()=>{const list=process.argv.slice(2);const b=await chromium.launch();let i=0;const work=async()=>{const p=await b.newPage();while(i<list.length){const s=list[i++];const d=O+s+'/';
 for(const [h,f,w,hh] of [['brochure.html','brochure.pdf','297mm','210mm'],['plan.html','payment-plan.pdf','210mm','297mm']]){if(!fs.existsSync(d+h))continue;await p.goto('http://localhost:8099/'+s+'/'+h,{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);
  const over=await p.evaluate(()=>[...document.querySelectorAll('.pg')].map((g,i)=>{const r=g.getBoundingClientRect();let m=0;for(const e of g.querySelectorAll('p,table,h1,h2,h3,td,b')){if(e.closest('svg'))continue;const q=e.getBoundingClientRect();m=Math.max(m,q.bottom-r.bottom,q.right-r.right)}return m>1?`p${i+1}+${Math.round(m)}`:''}).filter(Boolean).join(' '));
  if(over)console.log('OVER',s,f,over);await p.pdf({path:d+f,width:w,height:hh,printBackground:true,preferCSSPageSize:true})}
 }await p.close()};await Promise.all([1,2].map(work));await b.close()})()
