// Real Windows trial: sound card emulator, a page that plays a tone, then the watchers.
const { Pc } = require('../src/lib/pc'); const { watchNowPlaying } = require('../src/lib/now-playing'); const { spawn } = require('child_process');
const pc = new Pc(); const last = {}; let n = {};
for (const k of ['apps','peaks','outputs','front','stats','gpu']) pc.on(k, (d) => { n[k]=(n[k]||0)+1; const s=JSON.stringify(d); if (n[k]<4 || k==='apps') console.log(k, s.slice(0,700)); last[k]=d; });
pc.start(); pc.watch({mixer:true,stats:true});
const song = watchNowPlaying((m)=>console.log('song', JSON.stringify(m && {...m, art: m.art? m.art.length: m.art})));
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{ await wait(16000); const t=(last.apps||[]).find(a=>a.id.includes('electron')); console.log('TARGET',JSON.stringify(t));
 if(t){pc.setLevel(t.id,35);await wait(1500);console.log('LEVEL',last.apps.find(a=>a.id===t.id).level);pc.setMute(t.id,true);await wait(1500);console.log('MUTED',last.apps.find(a=>a.id===t.id).muted);pc.setMute(t.id,false);}
 const o=(last.outputs||[]).find(x=>!x.on); if(o){pc.setOutput(o.id);await wait(2500);console.log('OUTPUT',JSON.stringify(last.outputs));}
 song.say('seek 40'); await wait(3500); song.say('repeat'); song.say('shuffle'); await wait(2500); console.log('COUNTS',JSON.stringify(n)); song.stop(); pc.stop(); process.exit(0); })();
