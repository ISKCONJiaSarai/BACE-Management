(() => {
  'use strict';
  const get = () => window.baceDemoContext?.() || null;
  const home = '#/';
  function buildSteps(ctx) {
    const steps = [
      {title:'Welcome to BACE', copy:'Start here to see community updates. This short tour shows the tools you can use.', target:'.app-header .brand, .app-header'},
      {title:'Your seva today', copy:'Open Today\u2019s Updates to see your assigned seva and timely notices.', target:'.mobile-today-btn, .today-panel-tab', route:home},
      {title:'Classes and programmes', copy:'Open Calendar to check a date for classes, events or other community programmes.', target:'.botnav [data-r="#/calendar"], .header-nav a[href="#/calendar"]', route:home},
      {title:'Find a devotee', copy:'Use Devotees to find a profile, or open your name from the menu to see your own.', target:'.botnav [data-r="#/devotees"], .header-nav a[href="#/devotees"]', route:home}
    ];
    const preaching = ['facilitator','preaching_coord','preaching_manager','coordinator','area_leader','admin','counsellor'].includes(ctx.role);
    const management = ['dept_head','internal_manager','coordinator','area_leader','admin','counsellor'].includes(ctx.role);
    if (preaching) {
      steps.push({title:'Your preaching batches', copy:ctx.role==='facilitator'?'Pick your assigned batch to prepare for class and follow up with students.':'Open an active batch to check its upcoming sessions and attendance trend.', target:'.bace-hub-title', route:'#/preaching'});
      if(ctx.batch){
        const route='#/batch/'+encodeURIComponent(ctx.batch);
        steps.push({title:'Class & Care',copy:'Choose a session to mark attendance. Open Student Progress or Follow-up to review the students you support.',route,tab:'attendance',target:'.bace-att-subtabs'});
        if(ctx.role!=='facilitator')steps.push({title:'Batch reports',copy:'In Overview, choose the dates you need. Use Batch PDF beside the batch name to export the report.',route,tab:'overview',target:'[data-act="export-preach-batch-pdf"]'});
      }
    }
    if(management)steps.push({title:'Your department',copy:'Open your department in Dept. Hub. Use the weekly rota to plan and the daily chart to record what actually happened.',route:'#/mgmt',target:ctx.department?'.dept-tile-card[data-id="'+CSS.escape(ctx.department)+'"], .dept-tile-card':'.dept-tile-card'});
    if(ctx.administration)steps.push({title:'Administration',copy:ctx.role==='preaching_manager'?'In Batches, tap Edit to update the class schedule or assign the coordinator, in-charge, facilitators and volunteers.':ctx.role==='internal_manager'?'Open Departments to update Management department settings.':'Use the settings tabs available to you to manage your departments or batches.',route:'#/admin',target:'.view [data-act="edit-batch"], .view [data-act="edit-dept"], .view .tabs'});
    steps.push({title:'Ask BACE AI',copy:'Tap the floating button to ask about seva, programmes or records you can access.',route:home,target:'.bace-ai-fab'});
    steps.push({title:'Replay anytime',copy:'Open the menu and choose Demo. On a computer, you can also find Demo under your account.',route:home,target:'.header-mobile-menu, .header-controls [data-act="account"]'});
    return steps;
  }
  if(typeof module==='object'&&module.exports){module.exports={buildSteps};return;}
  const auth = (ctx,method) => fetch('/api/auth/demo',{method,cache:'no-store',headers:{Authorization:'Bearer '+ctx.token},signal:AbortSignal.timeout(8000)});
  const seenKey=ctx=>'bace_demo_seen:'+ctx.account;
  const seen=ctx=>{try{return localStorage.getItem(seenKey(ctx))==='1';}catch{return false;}};
  const remember=ctx=>{try{localStorage.setItem(seenKey(ctx),'1');}catch{}};
  let state=null, pending=null, confirmed='', checked=null, scheduled=0, frame=0;
  let ui=null;
  function createUI(){
    const dlg=document.createElement('dialog');
    dlg.className='bace-demo';
    dlg.setAttribute('aria-labelledby','bace-demo-title');
    dlg.setAttribute('aria-describedby','bace-demo-copy');
    dlg.innerHTML='<div class="bace-demo-spot" aria-hidden="true" hidden></div><div class="bace-demo-arrow" aria-hidden="true" hidden>&#8595;</div><article class="bace-demo-card"><header><span class="bace-demo-count"></span><button type="button" data-tour="skip" aria-label="Skip demo">Skip</button></header><h2 id="bace-demo-title" tabindex="-1"></h2><p id="bace-demo-copy"></p><footer><button type="button" data-tour="back">Back</button><button type="button" data-tour="next" class="bace-demo-next">Next</button></footer></article>';
    document.body.append(dlg);
    dlg.addEventListener('cancel',e=>{e.preventDefault();finish(true);});
    dlg.addEventListener('click',e=>{
      const btn=e.target.closest('[data-tour]');
      if(!btn||!state)return;
      if(btn.dataset.tour==='skip')finish(true);
      if(btn.dataset.tour==='back'&&state.step>0)activate(state.step-1);
      if(btn.dataset.tour==='next'){
        if(state.step+1>=state.steps.length)finish(true);
        else activate(state.step+1);
      }
    });
    return {
      dlg, spot:dlg.querySelector('.bace-demo-spot'), arrow:dlg.querySelector('.bace-demo-arrow'),
      card:dlg.querySelector('.bace-demo-card'), title:dlg.querySelector('h2'), copy:dlg.querySelector('p'),
      count:dlg.querySelector('.bace-demo-count'), back:dlg.querySelector('[data-tour="back"]'), next:dlg.querySelector('[data-tour="next"]')
    };
  }
  const visible = el => {
    if(!el||el.closest('[hidden]'))return false;
    const r=el.getBoundingClientRect(), css=getComputedStyle(el);
    return r.width>1&&r.height>1&&css.visibility!=='hidden'&&Number(css.opacity)!==0;
  };
  function place(){
    if(!state||!ui.dlg.open)return;
    const step=state.steps[state.step], matched=(!step.route||step.route===get()?.route);
    const target=matched&&step.target.split(',').map(sel=>[...document.querySelectorAll(sel)].find(visible)).find(Boolean);
    if(target&&target!==state.target) {
      state.target=target;
      const r=target.getBoundingClientRect();
      if(r.top<8||r.bottom>innerHeight-8)target.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    }
    const winW=innerWidth,winH=innerHeight,edge=12,cardHeight=ui.card.offsetHeight, cardWidth=ui.card.offsetWidth;
    const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
    let x=(winW-cardWidth)/2,y=(winH-cardHeight)/2;
    const r=target?.getBoundingClientRect();
    const show=!!r&&r.right>0&&r.left<winW&&r.bottom>0&&r.top<winH;
    ui.spot.hidden=!show;ui.arrow.hidden=!show;
    if(show){
      const left=clamp(r.left-4,2,winW-2), right=clamp(r.right+4,2,winW-2);
      const top=clamp(r.top-4,2,winH-2), bottom=clamp(r.bottom+4,2,winH-2);
      const center=(left+right)/2, below=winH-bottom>top;
      const available=below?winH-bottom:top;
      if(available<cardHeight+34){
        ui.spot.hidden=true;
        ui.arrow.hidden=true;
      }else{
        Object.assign(ui.spot.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});
        x=clamp(center-cardWidth/2,edge,winW-edge-cardWidth);
        y=below?bottom+22:top-cardHeight-22;
        ui.arrow.textContent=below?'\u2191':'\u2193';
        Object.assign(ui.arrow.style,{left:clamp(center,edge+10,winW-edge-10)+'px',top:(below?bottom+1:top-21)+'px'});
      }
    }
    ui.dlg.classList.toggle('has-spot',!ui.spot.hidden);
    ui.card.style.left=clamp(x,edge,winW-cardWidth-edge)+'px';
    ui.card.style.top=clamp(y,edge,winH-cardHeight-edge)+'px';
  }
  const enqueuePlace=()=>{if(state&&!frame)frame=requestAnimationFrame(()=>{frame=0;place();});};
  function activate(index){
    const before=get();
    if(!state||!before||before.token!==state.ctx.token){finish(false);return;}
    const step=state.steps[index];
    state.step=index;state.target=null;
    ui.title.textContent=step.title;ui.copy.textContent=step.copy;
    ui.count.textContent='BACE Demo \u00b7 '+(index+1)+' of '+state.steps.length;
    ui.back.hidden=index===0;
    ui.next.textContent=index+1===state.steps.length?'Done':'Next';
    ui.title.focus({preventScroll:true});
    if(step.route&&(before.route!==step.route||step.tab))before.navigate(step.route,step.tab);
    enqueuePlace();
  }
  function finish(restore){
    if(!state)return;
    const previous=state;
    state=null;
    ui.dlg.close();
    const ctx=get();
    if(restore&&ctx?.token===previous.ctx.token){
      if(ctx.route!==previous.origin||ctx.batchTab!==previous.ctx.batchTab||ctx.classTab!==previous.ctx.classTab)ctx.navigate(previous.origin,previous.ctx.batchTab,previous.ctx.classTab);
      const focus = previous.trigger?.isConnected?previous.trigger:document.querySelector('.header-mobile-menu, .header-controls [data-act="account"]');
      focus?.focus({preventScroll:true});
    }
  }
  async function persist(ctx){
    try{const res=await auth(ctx,'PUT');if(!res.ok)throw Error();
      if(get()?.token===ctx.token)confirmed=ctx.token;
    }catch{}
  }
  function launch(ctx) {
    if(state||!ctx||ctx.blocked)return;
    if(!ui)ui=createUI();
    try{ui.dlg.showModal();}catch{return;}
    state={ctx,steps:buildSteps(ctx),step:0,target:null,origin:ctx.route,trigger:document.activeElement};
    remember(ctx);
    void persist(ctx);
    activate(0);
  }
  async function check(){
    const ctx=get();
    if(!ctx){checked=null;return;}
    if(state&&state.ctx.token!==ctx.token)finish(false);
    if(ctx.blocked||state)return;
    if(confirmed===ctx.token)return;
    if(seen(ctx)){
      if(!checked||checked.token!==ctx.token||Date.now()-checked.at>30000){
        checked={token:ctx.token,at:Date.now()};
        void persist(ctx);
      }
      return;
    }
    if(pending===ctx.token||checked?.token===ctx.token&&Date.now()-checked.at<8000)return;
    checked={token:ctx.token,at:Date.now()};pending=ctx.token;
    try{
      const res=await auth(ctx,'GET');
      if(!res.ok)return;
      const status=await res.json(), now=get();
      if(now?.token!==ctx.token||typeof status.seen!=='boolean')return;
      if(status.seen){remember(now);confirmed=now.token;}
      else if(!seen(now)&&!state)launch(now);
    }catch{}finally{if(pending===ctx.token)pending=null;}
  }
  function update(){
    const ctx=get();
    if(state&&(!ctx||state.ctx.token!==ctx.token))finish(false);
    if(state){enqueuePlace();return;}
    if(!scheduled)scheduled=setTimeout(()=>{scheduled=0;void check();},220);
  }
  window.BaceDemo={update,replay:()=>{const ctx=get();if(ctx&&!ctx.blocked)launch(ctx);}};
  addEventListener('hashchange',update);
  addEventListener('resize',enqueuePlace);
  addEventListener('online',update);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)update();});
  addEventListener('scroll',enqueuePlace,{capture:true,passive:true});
  window.visualViewport?.addEventListener('resize',enqueuePlace);
  update();
})();
