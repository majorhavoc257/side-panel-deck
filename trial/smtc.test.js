const test=require('node:test'),assert=require('node:assert'),{spawn}=require('child_process'),path=require('path');
const {watchNowPlaying}=require('../src/lib/now-playing'),{UpNext}=require('../src/lib/up-next'),{EventEmitter}=require('events');
test('real session', async()=>{ const el=spawn(require('electron'),[path.join(__dirname,'smtc-app.js')],{stdio:'inherit'}); let up; const t0=Date.now();
 const music=watchNowPlaying(m=>{console.log('SONG',Date.now()-t0,m&&m.title,m&&m.app); if(m)up.see({media:{...m,app:'Spotify.exe'}});});
 up=new UpNext({spotify:Object.assign(new EventEmitter(),{tokens:null,state:{},stop(){},quiet:0,canJump:false}),apple:Object.assign(new EventEmitter(),{watch(){},stop(){}}),skip:()=>music.say('next')});
 for(let i=0;i<120&&up.media?.title!=='One';i++)await new Promise(r=>setTimeout(r,250)); console.log('START',up.media?.title);
 up.found={next:['Two','Three','Four','Five'].map(title=>({title,artist:''}))}; const a=Date.now(); const ok=await up.play(2,'Four'); console.log('RESULT',ok,up.media?.title,Date.now()-a,'ms'); music.stop(); el.kill(); assert.ok(ok&&up.media.title==='Four'); });
