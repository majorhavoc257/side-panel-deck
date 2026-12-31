const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.whenReady().then(async () => { const w = new BrowserWindow({ show: true }); await w.loadURL('data:text/html,<audio id=a loop></audio>');
 w.webContents.on('console-message', (e) => console.log('page', e.message));
 await w.webContents.executeJavaScript(`(async()=>{ const n=44100*20,b=new DataView(new ArrayBuffer(44+n*2)); const s=(o,t)=>[...t].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt(0))); s(0,'RIFF');b.setUint32(4,36+n*2,true);s(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);b.setUint32(24,44100,true);b.setUint32(28,88200,true);b.setUint16(32,2,true);b.setUint16(34,16,true);s(36,'data');b.setUint32(40,n*2,true); for(let i=0;i<n;i++)b.setInt16(44+i*2,3000*Math.sin(i/20),true);
 a.src=URL.createObjectURL(new Blob([b],{type:'audio/wav'})); let k=0; const T=['One','Two','Three','Four','Five']; const set=()=>navigator.mediaSession.metadata=new MediaMetadata({title:T[k],artist:'X'}); navigator.mediaSession.setActionHandler('nexttrack',()=>{k++;set();}); await a.play(); set(); console.log('playing'); })()`); });
setTimeout(() => app.quit(), 90000);
