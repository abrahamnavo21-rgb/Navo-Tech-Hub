const {chromium}=require('playwright');const fs=require('fs');
const D=__dirname+'/';
const tl=fs.readFileSync(D+'timeline.json','utf8');
fs.writeFileSync(D+'video_built.html',fs.readFileSync(D+'video.html','utf8').replace('__TIMELINE__',tl));
(async()=>{
 const mode=process.argv[2]||'stills';
 const b=await chromium.launch();const p=await b.newPage({viewport:{width:1920,height:1080}});
 p.on('pageerror',e=>console.log('ERR',e.message));
 await p.goto('file://'+D+'video_built.html');await p.waitForTimeout(500);
 const total=JSON.parse(tl).total;
 if(mode==='stills'){
  const ts=process.argv.slice(3).map(Number);
  for(const t of ts){await p.evaluate(t=>render(t),t);await p.screenshot({path:D+`still_${t}.jpg`,type:'jpeg',quality:80});}
 } else {
  fs.mkdirSync(D+'frames',{recursive:true});const fps=30;const n=Math.ceil(total*fps);
  for(let i=0;i<n;i++){await p.evaluate(t=>render(t),i/fps);await p.screenshot({path:D+`frames/f${String(i).padStart(5,'0')}.jpg`,type:'jpeg',quality:92});if(i%300==0)console.log(i,'/',n)}
 }
 await b.close();
})();
