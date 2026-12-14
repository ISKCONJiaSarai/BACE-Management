const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const h=fs.readFileSync('public/index.html','utf8');
const src=h.slice(h.indexOf('    let googleButtonObserver;'),h.indexOf('    async function handleGoogleAuthResponse'));
const widths=[];let observed;
const box={isConnected:true,clientWidth:248,replaceChildren(){}};
const sandbox={document:{getElementById:()=>box},getGoogleClientId:async()=> 'fixture',handleGoogleAuthResponse(){},
 console,ResizeObserver:class {constructor(cb){observed=cb;}observe(){}disconnect(){}},
 google:{accounts:{id:{initialize(){},renderButton(_,{width}){widths.push(width);}}}}};
vm.createContext(sandbox);
(async()=>{
 await vm.runInContext(src+'\ninitGoogleAuth()',sandbox);
 box.clientWidth=216;observed();
 box.clientWidth=288;observed();observed();
 box.clientWidth=500;observed();
 box.isConnected=false;box.clientWidth=230;observed();
 assert.deepEqual(widths,[248,216,288,320]);
 for(const x of h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))if(!/\b(src|type)\s*=/.test(x[1]))new vm.Script(x[2]);
 console.log('PASS: Google sign-in fits narrow layouts, reflows on resize, and keeps the desktop width.');
})().catch(e=>{console.error(e);process.exitCode=1});