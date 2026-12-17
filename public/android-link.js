'use strict';
(async () => {
  const status = document.getElementById('status');
  const button = document.getElementById('google');
  const returnLink = document.getElementById('return');
  const params = new URLSearchParams(location.search);
  const challenge = params.get('challenge'), state = params.get('state');
  const valid = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
  if (!valid(challenge) || !valid(state)) {
    status.textContent = 'Start the account link from the BACE AI Android app.';
    return;
  }
  try {
    const init = await fetch('/api/android/begin?'+new URLSearchParams({challenge,state}),{cache:'no-store'});
    const {clientId,nonce,ticket} = await init.json();
    if (!init.ok || !ticket || !window.google?.accounts?.id) throw Error();
    google.accounts.id.initialize({client_id:clientId,nonce,auto_select:false,ux_mode:'popup',callback:async ({credential}) => {
      status.textContent = 'Checking your BACE profile…';
      try {
        const res = await fetch('/api/android/authorize',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({ticket,credential}),cache:'no-store'});
        if (res.status === 403) {
          status.textContent = 'That Google account isn’t linked to an approved BACE profile. Try your BACE account.';
          return;
        }
        if (!res.ok) throw Error();
        const link = await res.json();
        if (!valid(link.code) || link.state !== state) throw Error();
        // The verified app link carries the code in the fragment, which the server never receives.
        returnLink.href = 'https://bace.iskconjiasarai.com/android-return#'+new URLSearchParams({code:link.code,state});
        returnLink.hidden=false; button.hidden=true;
        status.textContent = 'Account verified. Tap below within 90 seconds.';
      } catch {
        status.textContent = 'Couldn’t finish linking. Start again from the BACE AI app.';
      }
    }});
    google.accounts.id.renderButton(button,{type:'standard',text:'continue_with',size:'large'});
    status.textContent = '';
  } catch {
    status.textContent = 'Sign-in isn’t available right now. Go back to the app and try again.';
  }
})();
