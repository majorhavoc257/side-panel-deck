// Stand-in for the simulator: a big main view covering two popped-out displays.
const {app,BrowserWindow}=require('electron');app.disableHardwareAcceleration;
app.setPath('userData',require('path').join(require('os').tmpdir(),'simdata'));
app.whenReady().then(()=>{for(const [t,x,w,h,c] of [['PFD',20,300,300,'#046'],['ND',340,300,300,'#250'],['Microsoft Flight Simulator 2024 - 1.6',0,900,640,'#48a']]){const b=new BrowserWindow({x,y:t[0]==='M'?0:20,width:w,height:h,title:t,webPreferences:{backgroundThrottling:false}});b.loadURL('data:text/html,'+encodeURIComponent(`<title>${t}</title><body style="margin:0;background:${c};color:#fff;font:50px sans-serif">${t.slice(0,9)}<div id=a></div><script>setInterval(()=>a.textContent=(performance.now()/1000).toFixed(1),40)</script>`))}});
