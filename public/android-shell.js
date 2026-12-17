'use strict';
(() => {
 const params = new URLSearchParams(location.search);
 if (params.get('baceCompanion') !== '1' || params.get('native') !== '1') return;
 document.documentElement.classList.add('bace-native-ai','bace-ai-companion');
 const realFetch = window.fetch.bind(window);
 const native = {ready:false,unavailable:false,user:null, marker:'native-bace-companion'};
 let pending;
 function requestSession() {
   if (pending) return pending;
   pending=(async()=>{
     try {
       const res=await realFetch('/api/android/session',{cache:'no-store',signal:AbortSignal.timeout(8000)});
       if(res.status===401||res.status===403){
         native.unavailable=false;
         native.user=null;
       } else if(res.ok){
         const data=await res.json();
         native.user=data?.success?data.user:null;
         native.unavailable=false;
       } else {
         native.user=null; native.unavailable=true;
       }
     } catch {native.user=null;native.unavailable=true;}
     native.ready=true;
     return native.user;
   })().finally(()=>{pending=null;});
   return pending;
 }
 native.check=requestSession;
 native.fetch=realFetch;
 window.BACE_NATIVE_AI=native;
 // Authentication lives in an HttpOnly cookie. The existing UI uses a harmless
 // marker only for account/cache checks. Don't persist a website bearer token.
 window.fetch=async (resource,options)=>{
   const url=new URL(typeof resource==='string'?resource:resource.url||String(resource),location.href);
   if(url.origin!==location.origin || !url.pathname.startsWith('/api/'))return new Response(null,{status:403});
   const headers=new Headers(options?.headers||(resource instanceof Request?resource.headers:undefined));
   if(!url.pathname.startsWith('/api/android/'))headers.set('Authorization','Bearer '+native.marker);
   const res=await realFetch(resource,{...options,headers,cache:'no-store'});
   if(res.status===401&&!url.pathname.startsWith('/api/android/')&&native.user)void requestSession().then(()=>window.dispatchEvent(new Event('bace-native-session')));
   return res;
 };
})();
