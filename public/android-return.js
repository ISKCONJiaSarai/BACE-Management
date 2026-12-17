'use strict';
(() => {
 const p=new URLSearchParams(location.hash.slice(1));
 const code=p.get('code'), state=p.get('state'), clean=/^[A-Za-z0-9_-]{43}$/;
 history.replaceState(null,'','/android-return');
 if(!clean.test(code||'')||!clean.test(state||''))return;
 const link=document.getElementById('bace-android-return');
 link.href='https://bace.iskconjiasarai.com/android-return#'+new URLSearchParams({code,state});
 link.addEventListener('click', () => { document.querySelector('p').textContent='If the app does not open, check that Open supported links is enabled for BACE AI in Android Settings.'; });
 link.hidden=false;
})();