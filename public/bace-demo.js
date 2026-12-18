(() => {
  'use strict';
  const get = () => window.baceDemoContext?.() || null;
  const home = '#/';
  function buildSteps(ctx, detailed=true) {
    const steps = [
      {title:'Welcome to BACE', copy:'Start here to see community updates. This short tour shows the tools you can use.', target:'.app-header .brand, .app-header'},
      {title:'Your seva today', copy:'Open Today\u2019s Updates to see your assigned seva and timely notices.', target:'.mobile-today-btn, .today-panel-tab', route:home},
      {title:'Classes and programmes', copy:'Tap a date to see its classes, events and other programmes.', target:'.view [data-act="cal-jump-day"], .view .page-head', route:'#/calendar'},
      {title:'Find a devotee', copy:'Use the directory search to find a devotee. Tap their name to open the profile you can view.', target:'.view .devotee-page-head, .botnav [data-r="#/devotees"]', route:'#/devotees'}
    ];
    if(!detailed){
      steps.push({title:'Continue with your role',copy:'Open Menu, then Demo for a step-by-step walkthrough of the tools available to you.',route:home,target:'.header-mobile-menu, .header-controls [data-act="account"]'});
      return steps;
    }
    steps.splice(3,0,{title:'Switch calendar view',copy:'Choose Week to scan the schedule, Month to pick a date, or Day for details.',route:'#/calendar',target:'[data-act="cal-view"]'});
    steps.splice(5,0,{title:'Search the directory',copy:'Type a few letters of the name. Tap the matching devotee to open their profile.',route:'#/devotees',target:'.dev-search-input, .devotee-page-head'});
    if(!ctx.batch)steps.push({title:'Getting around Dept. Hub',copy:'Open a department card to see its services and schedule.',route:'#/mgmt',target:'.dept-tile-card, .view .page-head'});
    const preaching = ['facilitator','preaching_coord','preaching_manager','coordinator','area_leader','admin','counsellor'].includes(ctx.role);
    const management = ['dept_head','internal_manager','coordinator','area_leader','admin','counsellor'].includes(ctx.role);
    if (preaching) {
      steps.push({title:'Your preaching batches',copy:ctx.batch?'Open this batch to see its schedule and student tools.':'Expand a level to find the active batches.',target:ctx.batch?'.bace-hub-batch[href="#/batch/'+encodeURIComponent(ctx.batch)+'"], .bace-hub-toggle':'.bace-hub-toggle',route:'#/preaching',open:!!ctx.batch});
      if(ctx.batch){
        const route='#/batch/'+encodeURIComponent(ctx.batch);
        steps.push(
          {title:'Class & Care',copy:'Tap Class & Care beside Overview to open the student tools.',route,tab:'attendance',target:'[data-k="batchView"][data-v="attendance"]'},
          {title:'Open Attendance',copy:'Start in Attendance to see the class register.',route,target:'[data-k="batchAttView"][data-v="mark"]'},
          {title:'Choose a session',copy:'Select the class date before marking anyone. This selector appears when a class is available.',route,target:'.bace-strip-session, .bace-no-class, .bace-att-subtabs'},
          {title:'Mark the class',copy:'Swipe a student left for Present or right for Absent. Tap to mark Excused.',route,target:'.preach-att-row:not([hidden]), .bace-swipe-guide, .bace-att-subtabs'},
          {title:'Save attendance',copy:'Review the list, then tap Save Attendance. Unmarked students are saved as Absent.',route,target:'[data-act="preach-att-save"], .bace-att-subtabs'},
          {title:'Record a call',copy:'Tap the dots next to a student. Open Note response, choose the reply, and save the comment.',route,target:'[data-act="toggle-member-inline-acts"], .bace-att-subtabs'},
          {title:'Student Progress',copy:'Open Student Progress to review attendance, japa, hearing and reading.',route,target:'[data-k="batchAttView"][data-v="progress"]'},
          {title:'Follow-up',copy:'Open Follow-up to see the students you need to contact and the next action.',route,target:'[data-k="batchAttView"][data-v="followup"]'}
        );
        if(ctx.role!=='facilitator'){
          steps.push(
            {title:'Calling Report',copy:'After choosing a session, tap the gold report icon to review calling responses and notes.',route,target:'[data-act="open-calling-report-pdf"], .bace-att-subtabs'},
            {title:'Set the report dates',copy:'In Overview, choose the start and end dates for the attendance you want to review.',route,tab:'overview',target:'.bace-ov-dates'},
            {title:'Batch reports',copy:'Tap Batch PDF beside the batch name to export the report.',route,target:'[data-act="export-preach-batch-pdf"]'}
          );
        }
      }
    }
    if(management)steps.push({title:'Your department',copy:'Open your department in Dept. Hub. Use the weekly rota to plan and the daily chart to record what actually happened.',route:'#/mgmt',target:ctx.department?'.dept-tile-card[data-id="'+CSS.escape(ctx.department)+'"], .dept-tile-card':'.dept-tile-card'});
    if(management&&ctx.department)steps.push({title:'Review daily seva',copy:'Use the daily chart for actual completion. Change recurring assignments in the weekly chart only.',route:'#/dept/'+encodeURIComponent(ctx.department),target:'.view [data-act="roster-view-mode"][data-m="single-day"], .view .page-head'});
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
  function fitWithin(card,target){
    return card.bottom<=target.top||card.top>=target.bottom||card.right<=target.left||card.left>=target.right;
  }
  const visible = el => {
    if(!el||el.closest('[hidden]'))return false;
    if(el.closest('.bace-hub-reveal[inert]'))return false;
    const r=el.getBoundingClientRect(), css=getComputedStyle(el);
    return r.width>1&&r.height>1&&css.visibility!=='hidden'&&Number(css.opacity)!==0;
  };
  function place(){
    if(!state||!ui.dlg.open)return;
    const step=state.steps[state.step], ctx=get(), matched=(!step.route||step.route===ctx?.route);
    if(matched&&step.open)ctx?.openBatch?.();
    const target=matched&&step.target.split(',').map(sel=>[...document.querySelectorAll(sel)].find(visible)).find(Boolean);
    const viewport=window.visualViewport;
    const winW=viewport?.width||innerWidth,winH=viewport?.height||innerHeight,edge=12;
    const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
    const chrome=Array.from(document.querySelectorAll('.botnav, .mobile-today-btn, .bace-ai-fab')).filter(visible).map(el=>el.getBoundingClientRect());
    const bottomEdge=Math.min(winH-edge,...chrome.filter(r=>r.top>winH*.65).map(r=>r.top-8));
    const pageTop=Math.max(edge,Math.min(110,document.querySelector('.app-header')?.getBoundingClientRect().bottom||edge));
    if(target&&target!==state.target) {
      state.target=target;
      const r=target.getBoundingClientRect();
      if(r.top<edge||r.bottom>bottomEdge&&r.bottom<winH-edge||r.bottom>winH)target.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    }
    const cardHeight=ui.card.offsetHeight,cardWidth=ui.card.offsetWidth;
    let x=(winW-cardWidth)/2, y=Math.max(edge,bottomEdge-cardHeight);
    const r=target?.getBoundingClientRect();
    const show=!!r&&r.right>0&&r.left<winW&&r.bottom>0&&r.top<winH;
    ui.spot.hidden=!show;ui.arrow.hidden=true;
    if(show){
      const left=clamp(r.left-4,2,winW-2),right=clamp(r.right+4,2,winW-2);
      const top=clamp(r.top-4,2,winH-2),bottom=clamp(r.bottom+4,2,winH-2),center=(left+right)/2;
      const gap=24, canFitBelow=bottom+gap+cardHeight<=bottomEdge, canFitAbove=top-gap-cardHeight>=pageTop;
      if(!canFitBelow&&!canFitAbove&&getComputedStyle(target).position!=='fixed'&&top>pageTop&&bottom<bottomEdge&&bottom-top<160){
        const offset=Math.max(0,bottom+gap+cardHeight-bottomEdge);
        if(offset&&state.adjusted!==target){state.adjusted=target;window.scrollBy({top:offset,behavior:'instant'});enqueuePlace();return;}
      }
      const below=canFitBelow||!canFitAbove&&bottomEdge-bottom>=top-pageTop;
      const fits=canFitBelow||canFitAbove;
      Object.assign(ui.spot.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});
      if(fits){
        x=clamp(center-cardWidth/2,edge,winW-edge-cardWidth);
        y=below?bottom+gap:top-cardHeight-gap;
        ui.arrow.hidden=false;
        ui.arrow.textContent=below?'\u2191':'\u2193';
        Object.assign(ui.arrow.style,{left:clamp(center,edge+10,winW-edge-10)+'px',top:(below?bottom+2:top-21)+'px'});
      }else if(y<bottom&&y+cardHeight>top){
        const opposite=Math.max(edge,pageTop);
        if(opposite+cardHeight<=top)y=opposite;
        else if(bottom+8+cardHeight<=winH-edge)y=bottom+8;
        else ui.spot.hidden=true;
      }
    }
    if(r&&!fitWithin({left:x,top:y,right:x+cardWidth,bottom:y+cardHeight},r)){ui.spot.hidden=true;ui.arrow.hidden=true;}
    ui.dlg.classList.toggle('has-spot',!ui.spot.hidden);
    ui.card.style.left=clamp(x,edge,winW-cardWidth-edge)+'px';
    ui.card.style.top=clamp(y,edge,winH-cardHeight-edge)+'px';
  }
  const enqueuePlace=()=>{if(state&&!frame)frame=requestAnimationFrame(()=>{frame=0;place();});};
  function activate(index){
    const before=get();
    if(!state||!before||before.token!==state.ctx.token){finish(false);return;}
    const step=state.steps[index];
    state.step=index;state.target=null;state.adjusted=null;
    ui.title.textContent=step.title;ui.copy.textContent=step.copy;
    ui.count.textContent='BACE Demo \u00b7 '+(index+1)+' of '+state.steps.length;
    ui.back.hidden=index===0;
    ui.next.textContent=index+1===state.steps.length?'Done':'Next';
    ui.title.focus({preventScroll:true});
    if(step.route&&(before.route!==step.route||step.tab))before.navigate(step.route,step.tab);
    enqueuePlace();
    for(const ms of [110,320,700])setTimeout(enqueuePlace,ms);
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
  function launch(ctx,detailed=false) {
    if(state||!ctx||ctx.blocked)return;
    if(!ui)ui=createUI();
    try{ui.dlg.showModal();}catch{return;}
    const all=buildSteps(ctx,!!detailed);
    const page=typeof detailed==='string'?all.filter(s=>s.route===detailed||(detailed.startsWith('#/batch/')&&s.route?.startsWith('#/batch/'))):[];
    if(page.length&&detailed.startsWith('#/batch/'))for(const step of page)step.route=detailed;
    state={ctx,steps:page.length?page:all,step:0,target:null,origin:ctx.route,trigger:document.activeElement};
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
  window.BaceDemo={update,replay:(page=false)=>{const ctx=get();if(ctx&&!ctx.blocked)launch(ctx,page?ctx.route:true);}};
  addEventListener('hashchange',update);
  addEventListener('resize',enqueuePlace);
  addEventListener('online',update);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)update();});
  addEventListener('scroll',enqueuePlace,{capture:true,passive:true});
  window.visualViewport?.addEventListener('resize',enqueuePlace);
  update();
})();
