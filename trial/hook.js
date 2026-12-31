const {BrowserWindow}=require('electron');
require('http').createServer((q,s)=>{let b='';q.on('data',d=>b+=d).on('end',async()=>{try{const w=(t)=>BrowserWindow.getAllWindows().find(x=>x.webContents.getURL().includes(t));const r=await eval(`(async()=>{${b}})()`);s.end(typeof r==='string'?r:JSON.stringify(r)||'')}catch(e){s.end('ERR '+e.stack)}})}).listen(9999,'127.0.0.1');
