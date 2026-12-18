(() => {
  'use strict';
  const get = () => window.baceDemoContext?.() || null;
  const home = '#/';
  function buildSteps(ctx, detailed=true) {
    const step=(route,title,copy,target,extra={})=>({route,title,copy,target,...extra});
    const nav=(section,title,copy,selector,next)=>step(home,title,copy,selector,{section,next,entry:true});
    const deptKey=/^[\w-]+$/.test(ctx.department||'')?ctx.department:'';
    const cal='#/calendar',dev='#/devotees',preach='#/preaching',mgmt='#/mgmt',admin='#/admin';
    const steps=[
      step(home,'Welcome to BACE','Start on Home. The bottom bar takes you to the main sections.','.app-header .brand'),
      step(home,'Your seva today','Tap Today’s Updates to see your assigned seva and notices.','.mobile-today-btn, .today-panel-tab'),
      nav(cal,'Find Calendar','Calendar is in the bottom bar on your phone, or the top menu on a computer.','.botnav [data-r="#/calendar"], .header-nav a[href="#/calendar"]','Open Calendar'),
      step(cal,'Choose a calendar view','Week shows the schedule at a glance. Month shows all dates; Day shows one day.','[data-act="cal-view"][data-v="week"]',{calView:'week'}),
      step(cal,'Choose a date','In Week view, tap the day and date at the top of that day’s column to open its schedule.','.view .cal-week-head[data-act="cal-jump-day"]',{calView:'week',next:'Show day schedule'}),
      step(cal,'Read the day’s schedule','The Day view lists programme times and details. Use Today to return to the current date.','.cal-day-summary',{calView:'day',next:'Next: Devotees'}),
      nav(dev,'Find Devotees','Open Devotees from the bottom bar or top menu.','.botnav [data-r="#/devotees"], .header-nav a[href="#/devotees"]','Open Devotees'),
      step(dev,'Search for a devotee','Type part of a name in Search devotees. Open a matching name to see the profile.','.dev-search-input, .devotee-page-head',{directory:true}),
      step(home,'Ask BACE AI','Tap the purple button to ask about seva, classes or other records you can view.','.bace-ai-fab')
    ];
    if(!detailed){steps.push(step(home,'Replay the demo','Open Menu and choose Demo for the full walkthrough for your role.','.header-mobile-menu, .header-controls [data-act="account"]'));return steps;}
    steps.push(
      step(home,'Search across BACE','To look for a page, devotee or programme, tap the magnifying glass in the header.','.bace-header-search, .header-controls .searchbox'),
      step(home,'Use voice in BACE AI','Hold the purple button for voice, or open BACE AI and tap its microphone. Allow the microphone if asked; check the words in the chat.','.bace-ai-fab',{example:['Hold to speak','Microphone','Review transcript']}),
      step(home,'Ask for the right report','Tell BACE AI the batch, department or dates you need. Report options depend on your role.','.bace-ai-fab',{example:['Batch summary','Calling report','Share duty chart']})
    );
    if(ctx.profileId)steps.push(
      step(home,'Find your profile','Open the menu at the top right, then choose Profile. On desktop you can open Devotees and search for your name.','.header-mobile-menu, .header-controls [data-act="account"]',{next:'Open my profile'}),
      step('#/devotee/'+encodeURIComponent(ctx.profileId),'Review your profile','Your profile brings together information you can view about yourself. Look for Sadhana or attendance where shown.','.view h1, .view .dev-hero'),
      step('#/devotee/'+encodeURIComponent(ctx.profileId),'Upload a profile photo','Tap your picture or initials at the top of My Profile. Choose a photo from your phone or take a new one.','[data-act="pick-devotee-photo"]',{example:['Choose from Photos / Files','Take Photo (Camera)']})
    );
    steps.push(
      step(home,'Find Notifications','Open the top-right menu and choose Notifications. On a computer, use the bell in the header.','.header-mobile-menu, .header-controls [data-act="notifications"]',{next:'Open Notifications'}),
      step('#/notifications','Read a notification','Tap a notification to open its linked page when there is one. Use the three dots by Notifications for Mark all read, Clear read or Sync.','[data-act="toggle-notif-menu"]')
    );
    steps.push(step(home,'Read the Noticeboard','Scroll down on Home to see announcements and posters. If a notice has a button, tap it for more details.','.noticeboard-title'));
    if(ctx.noticeboardAdmin)steps.push(
      step(home,'Manage the Noticeboard','Tap Manage beside the Noticeboard heading on Home. It opens Administration → Noticeboard.','[data-act="open-admin-noticeboard"]',{next:'Open Noticeboard settings'}),
      step(admin,'Add a notice or poster','Tap Add Notice / Poster. Enter a title and a short summary. You can add a badge or a button link if needed.','[data-act="add-noticeboard"]',{adminTab:'Noticeboard',example:['Title','Summary / Details','Badge']}),
      step(admin,'Publish a notice','In the notice form, add a poster if needed. Review the title and details before tapping Publish Notice.','[data-act="add-noticeboard"]',{adminTab:'Noticeboard',example:['Upload Poster / Image','Publish Notice']}),
      step(admin,'Pause or reactivate a notice','Find the notice in the list. Tap Pause to hide it from Home; tap Activate to show it again.','[data-act="toggle-noticeboard"]',{adminTab:'Noticeboard'})
    );
    const preaching=['facilitator','preaching_coord','preaching_manager','coordinator','area_leader','admin','counsellor','co_director','assistant_director'].includes(ctx.role);
    const management=['dept_head','internal_manager','coordinator','area_leader','admin','counsellor','co_director','assistant_director'].includes(ctx.role);
    if(preaching){
      steps.push(
        nav(preach,'Find Preaching','Use Preaching in the bottom bar. On a computer, look for Teaching in the top menu.','.botnav [data-r="#/preaching"], .header-nav a[href="#/preaching"]','Open Preaching'),
        step(preach,'Find the batch level','Expand a level to see its active batches.','.bace-hub-toggle',{hub:'closed',next:'Expand level'}),
        step(preach,'Find an active batch','The opened level shows batch cards. Select a card you can access.','.bace-hub-level.is-open, .bace-hub-toggle',{hub:'open'})
      );
      if(ctx.schedule)steps.push(
        step(preach,'Find the schedule','Tap Schedule at the top of Batch Hub to choose the month you want.','[data-act="open-monthly-schedule"]'),
        step(preach,'Preview the schedule image','Tap the share icon beside Schedule. It opens a preview of the selected month, not a screenshot of the website.','[data-act="share-monthly-schedule-photo"]'),
        step(preach,'Download or share the schedule','Choose Download to save the PNG, or WhatsApp to pick a chat. Review the month before sharing.','[data-act="share-monthly-schedule-photo"]',{example:['Download PNG','WhatsApp']})
      );
      if(ctx.combined)steps.push(
        step(preach,'Find Combined Reports','Scroll to Combined Reports below the batch levels.','[data-act="open-combined-export"]'),
        step(preach,'Choose batches and months','Tick the batches and months to include, then tap Preview PDF. The report includes a summary and detailed batch sections.','[data-act="open-combined-export"]',{example:['Select Batches','Select Months','Preview PDF']}),
        step(preach,'Save the combined PDF','Review the preview, then choose Print / Save as PDF. To share the PDF, attach the saved file yourself.','[data-act="open-combined-export"]',{example:['Print / Save as PDF']})
      );
      if(ctx.batch){
        const route='#/batch/'+encodeURIComponent(ctx.batch);
        const row='.bace-hub-batch[href="'+route+'"]';
        const care=(title,copy,target,extra={})=>step(route,title,copy,target,{tab:'attendance',classTab:'mark',...extra});
        steps.push(
          step(preach,'Your preaching batches','Select this batch card to open the batch.',row,{hub:'open',next:'Open batch'}),
          step(route,'Start in Overview','Overview shows the batch’s class schedule and attendance trend.','[data-k="batchView"][data-v="overview"]',{tab:'overview'}),
          step(route,'Class & Care','Class & Care is beside Overview. Open it to see Attendance and the student tools.','[data-k="batchView"][data-v="attendance"]',{tab:'overview',next:'Open Class & Care'}),
          care('Open Attendance','In Class & Care, tap Attendance, the first tab, to open the student list.','[data-k="batchAttView"][data-v="mark"]'),
          care('Choose a session','Choose a class date in the session box. If it says No class, there is no session to mark yet.','.bace-strip-session, .bace-no-class'),
          care('Find or filter students','Above the student list, tap Find member to search by name.','[data-preach-search], [data-act="toggle-preach-search"][aria-label="Find member"]'),
          care('Mark the class','Swipe left on a student card to reveal attendance. Tap a status once; swiping alone does not mark it.','[data-demo-capability="attendance-swipes"]',{live:'attendance',example:['✓ Present','0 Excused','✕ Absent']}),
          care('Save attendance','Review the marks, then tap Save Attendance. Unmarked students are saved as Absent.','[data-act="preach-att-save"]',{requiresTarget:true}),
          care('Find student actions','Swipe right on a student card to reveal its contact icons. The three dots are another way to open them.','[data-demo-capability="attendance-swipes"]',{live:'contact',example:['Call','WhatsApp','Note response']}),
          care('Call or open WhatsApp','Tap Call to open your dialler or WhatsApp to open the chat. These need a saved phone number.','[data-demo-capability="attendance-swipes"]',{live:'contact'}),
          care('Note the response','Tap Note response. Choose a response, add a short note, then Save. Use the close button to leave without saving.','[data-demo-capability="attendance-swipes"]',{live:'contact',example:['Coming','Not coming','No answer','Not sure']})
        );
        if(ctx.batchReports)steps.push(
          care('Calling Report','In Attendance, choose a session, then tap the gold report icon beside the filters.','[data-act="open-calling-report-pdf"]'),
          care('Read the Calling Report','Check call responses at the top. Find saved comments and summaries below.','[data-act="open-calling-report-pdf"]'),
          care('Save or share the Calling Report','Download Photo saves the report as a PNG. Copy Photo copies it where supported; Share to WhatsApp lets you choose a chat.','[data-act="open-calling-report-pdf"]',{example:['Download Photo (PNG)','Copy Photo','Share to WhatsApp']})
        );
        steps.push(
          care('Find Student Progress','Student Progress is beside Attendance. Open it to see attendance, japa, hearing and reading.','[data-k="batchAttView"][data-v="progress"]',{next:'Open Student Progress'}),
          care('Review Student Progress','Find the student, then review the progress shown for them.','.view [data-k="batchAttView"][data-v="progress"]',{classTab:'progress'}),
          care('Find Follow-up','Follow-up is beside Student Progress. Open it to see the next action for each student.','[data-k="batchAttView"][data-v="followup"]',{classTab:'progress',next:'Open Follow-up'}),
          care('Review Follow-up','Use this list to review who needs a follow-up.','[data-k="batchAttView"][data-v="followup"]',{classTab:'followup'})
        );
        if(ctx.batchReports)steps.push(
          care('Find Student PDF','While in Class & Care, tap Student PDF beside the batch name to preview student progress and calling-note summaries.','[data-act="export-student-progress-pdf"]',{classTab:'progress'}),
          care('Save the Student PDF','Review the students and notes in the preview. Use Print / Save as PDF to keep a copy.','[data-act="export-student-progress-pdf"]',{classTab:'progress',example:['Print / Save as PDF']}),
          care('Return to Overview','Tap Overview beside Class & Care to prepare a batch report.','[data-k="batchView"][data-v="overview"]',{classTab:'followup',next:'Open Overview'}),
          step(route,'Set the report dates','Choose the start and end dates for the attendance you want.','.bace-ov-dates',{tab:'overview'}),
          step(route,'Batch reports','In Overview, Batch PDF is beside the batch name at the top. Tap it to preview the selected dates.','[data-act="export-preach-batch-pdf"]',{tab:'overview'}),
          step(route,'Save the Batch PDF','Review the dates and attendance in the preview, then use Print / Save as PDF.','[data-act="export-preach-batch-pdf"]',{tab:'overview',example:['Print / Save as PDF']})
        );
      }
    }
    steps.push(
      nav(mgmt,'Find Dept. Hub','Use Dept. Hub at the bottom, or Management in the top menu.','.botnav [data-r="#/mgmt"], .header-nav a[href="#/mgmt"]','Open Dept. Hub'),
      step(mgmt,management?'Your department':'Choose a department','Open a department card to see its services and schedule.',deptKey?'.dept-tile-card[data-id="'+deptKey+'"], .dept-tile-card':'.dept-tile-card',{next:management&&ctx.departmentRoute?'Open department':undefined})
    );
    if(ctx.departmentRoute){
      const d=ctx.departmentRoute;
      steps.push(step(d,'Review daily seva','Daily shows what happened on the selected date. Week shows the recurring roster when available.','[data-act="roster-view-mode"][data-m="single-day"], .view .page-head'));
      if(ctx.departmentModule==='morning'&&ctx.morningReports)steps.push(
        step(d,'Find the Morning Programme report','Tap Reports at the top of Morning Program. Choose the period in the report view.','[data-act="open-morning-reports"]'),
        step(d,'Save Morning Programme reports','Use PDF for a printable report or CSV for a spreadsheet where those buttons are available.','[data-act="open-morning-reports"]',{example:['PDF','CSV','Print / Save as PDF']})
      );
      if(ctx.departmentModule==='morning')steps.push(
        step(d,'Find Morning Programme stats','Open the Stats view, then choose the period you want.','.view .page-head'),
        step(d,'Share a Morning Programme stats image','Tap the photo icon in Stats. If your phone cannot share the image directly, save it and attach it to your message.','[data-act="share-morning-stats-photo"], .view .page-head')
      );
      if(['cleaning','deity'].includes(ctx.departmentModule)&&ctx.departmentReports)steps.push(
        step(d,'Save a department PDF','Open Stats and select Weekly or Monthly. Use PDF to preview the report for that period.','[data-act="export-devotee-report-pdf"], [data-act="roster-view-mode"][data-m="analytics"]',{example:['Weekly','Monthly','PDF']})
      );
      if(['cleaning','deity'].includes(ctx.departmentModule))steps.push(
        step(d,'Share the roster image','Tap the share icon on the roster to share an image of the displayed duties.','[data-act="share-roster-photo"], .view .page-head'),
        step(d,'Find the department stats image','Open Stats, choose a weekly or monthly period, then use the photo icon when it is available.','[data-act="share-dept-report-photo"], [data-act="roster-view-mode"][data-m="analytics"]')
      );
    }
    if(ctx.communityReports)steps.push(
      step(home,'Find Reports & Seva Charts','Use Reports in the top menu, or the Reports & Charts shortcut on Home where available.','.header-nav a[href="#/quick-reports"], .view a[href="#/quick-reports"], .app-header .brand',{next:'Open Reports & Charts'}),
      step('#/quick-reports','Filter the reports','Choose Deity, Morning Program, Cleaning, Preaching, or Devotees first.','[data-act="qr-scope"]'),
      step('#/quick-reports','Choose the report period','Use Today, Week, or Month where offered. Review the dates before sharing or exporting.','[data-act="qr-period"], [data-act="qr-scope"]'),
      step('#/quick-reports','Find the report export','Where your role allows, choose the PDF button for the report you selected. Use the chart or photo control for an image when available.','[data-act="qr-generate-pdf"], [data-act="export-morning-period-pdf"], [data-act="qr-scope"]')
    );
    if(ctx.administration)steps.push(
      step(home,'Find the menu','Open the menu at the top right. On desktop, open your account.','.header-mobile-menu, .header-controls [data-act="account"]',{next:'Show menu'}),
      step(home,'Find Administration','Choose Administration in the menu to open your settings.','#mobileNavDropdown [data-r="#/admin"], .modal [data-r="#/admin"]',{showMenu:true,next:'Open Administration'}),
      step(admin,'Administration',ctx.role==='preaching_manager'?'Open Batches and tap Edit to update the schedule or assign the team.':ctx.role==='internal_manager'?'Open Departments and tap Edit beside the department.':'Choose the settings tab for the department or batch you manage.','.view .tabs')
    );
    for(const tab of ctx.adminTabs||[]){
      const select='[data-k="admin"][data-v="'+tab+'"]';
      const on=(title,copy,target=select,extra={})=>step(admin,title,copy,target,{adminTab:tab,...extra});
      if(tab==='Notifications')steps.push(
        on('Find Notifications settings','In Administration, open Notifications to manage announcements.'),
        on('Create a notification','Fill in Title and Message. Choose the category and add a link only if needed.','#admNotifTitle'),
        on('Review and send a notification','Check the message before pressing Send Notification. Already-sent notifications cannot be edited here.','[data-act="send-admin-notif"]')
      );
      if(tab==='Departments')steps.push(
        on('Find Departments settings','In Administration, open Departments to see the departments you manage.'),
        on('Edit a department','Tap Edit next to your department. Update the details available to your role, then Save.','[data-act="edit-dept"]',{example:['Edit','Save']})
      );
      if(tab==='Batches')steps.push(
        on('Find Batches settings','In Administration, open Batches to see the batches you can manage.'),
        on('Edit a batch','Tap Edit beside the batch to update its name, schedule or class time.','[data-act="edit-batch"]'),
        ...((ctx.batchTeam||ctx.noticeboardAdmin)?[on('Assign the batch team','Type a name and select a match for Coordinator, In-charge, Facilitators or Volunteers. Then Save.','[data-act="edit-batch"]',{example:['Type name','Select match','Save']})]:[])
      );
      if(tab==='Approvals')steps.push(on('Review approvals','Check the applicant, then select their batch and any leadership assignment before approving.','[data-act="approve-devotee"], '+select));
      if(tab==='Users')steps.push(on('Review People & Roles','Use People & Roles to review access and change roles you are authorized to manage.'));
      if(tab==='Permissions')steps.push(on('Check the Permission Matrix','Use this tab to see which roles have access to each part of BACE.'));
      if(tab==='Audit')steps.push(on('Review the Audit Trail','Open Audit Trail to review who changed a record and when.'));
      if(tab==='Data')steps.push(on('Review Imports & Data','Open Imports & Data to review record totals and retention information.'));
    }
    if(ctx.inventoryAdmin)steps.push(
      step(mgmt,'Find Inventory & BBT books','Inventory is separate from Administration. Open the inventory register to review requests and stock.','a[href="#/inventory"]',{next:'Open Inventory'}),
      step('#/inventory','Open the stock register','Use Stock to see the catalogue and available quantities.','[data-act="add-inv-item"]',{stock:true}),
      step('#/inventory','Add a stock item or book','Tap Add item. Enter its name, type, category and quantity. This page adds items, not separate stores.','[data-act="add-inv-item"]',{stock:true,example:['Item or book title','Type','Total quantity']})
    );
    steps.push(
      step(home,'Find appearance settings','Open the top-right menu on a phone. On a computer, use the header theme button or open your account.','.header-mobile-menu, .header-controls .theme-toggle',{next:'Show theme setting'}),
      step(home,'Switch Light or Dark mode','Choose Light Mode or Dark Mode. Light is the default; the demo won’t change your choice.','#mobileNavDropdown [data-act="toggle-theme"], .modal [data-act="toggle-theme"], .header-controls .theme-toggle',{showMenu:true})
    );
    steps.push(step(home,'Replay anytime','Open Menu and choose Demo. On a computer you can also find it under your account.','.header-mobile-menu, .header-controls [data-act="account"]'));
    return steps;
  }
  function stepLocation(s){
    const route=s.route||'#/'; let trail;
    if(route.startsWith('#/batch/')){
      trail=['Preaching','Batch',s.tab==='attendance'?'Class & Care':'Overview'];
      if(s.tab==='attendance')trail.push({progress:'Student Progress',followup:'Follow-up'}[s.classTab]||'Attendance');
    }else if(route.startsWith('#/devotee/'))trail=['Devotees','My Profile'];
    else if(route.startsWith('#/dept/'))trail=['Dept. Hub','Department'];
    else trail=({'#/':['Home'],'#/calendar':['Calendar',s.calView==='day'?'Day view':'Week view'],'#/devotees':['Devotees','Directory'],'#/preaching':['Preaching','Batch Hub'],'#/mgmt':['Dept. Hub'],'#/attendance':['Dept. Hub','Morning Program'],'#/quick-reports':['Reports & Seva Charts'],'#/admin':['Administration'],'#/notifications':['Notifications']})[route]||['BACE'];
    if(s.adminTab)return ['Administration',s.adminTab];
    if(route==='#/inventory')return ['Dept. Hub','Inventory','Stock'];
    if(s.title==='Switch Light or Dark mode')return ['Home','Appearance'];
    if(s.title==='Read the Noticeboard'||s.title==='Manage the Noticeboard')return ['Home','Noticeboard'];
    if(s.title==='Find Administration')return ['Home','Menu'];
    return trail;
  }
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  function arrowPath(card,target){
    const cx=(target.left+target.right)/2,cy=(target.top+target.bottom)/2;
    const down=card.bottom<=target.top,up=card.top>=target.bottom;
    const start=down||up
      ?[clamp(cx,card.left+10,card.right-10),down?card.bottom:card.top]
      :[card.right<=target.left?card.right:card.left,clamp(cy,card.top+8,card.bottom-8)];
    const end=down||up?[cx,down?target.top:target.bottom]:[card.right<=target.left?target.left:target.right,cy];
    const dx=end[0]-start[0],dy=end[1]-start[1],len=Math.hypot(dx,dy)||1;
    const ux=dx/len,uy=dy/len, hx=end[0]-8*ux,hy=end[1]-8*uy;
    return 'M '+start.join(' ')+' L '+end.join(' ')+' M '+(hx+4*uy)+' '+(hy-4*ux)+' L '+end.join(' ')+' L '+(hx-4*uy)+' '+(hy+4*ux);
  }
  if(typeof module==='object'&&module.exports){module.exports={buildSteps,arrowPath,stepLocation};return;}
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
    dlg.innerHTML='<div class="bace-demo-spot" aria-hidden="true" hidden></div><svg class="bace-demo-arrow" aria-hidden="true" hidden><path class="bace-demo-arrow-path"/></svg><article class="bace-demo-card"><header><span class="bace-demo-count"></span><button type="button" data-tour="skip" aria-label="Skip demo">Skip</button></header><div class="bace-demo-location" aria-label="Current location"></div><h2 id="bace-demo-title" tabindex="-1"></h2><p id="bace-demo-copy"></p><div class="bace-demo-example" aria-label="Example controls" hidden></div><footer><button type="button" data-tour="back">Back</button><button type="button" data-tour="next" class="bace-demo-next">Next</button></footer></article>';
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
      arrowPath:dlg.querySelector('.bace-demo-arrow-path'),card:dlg.querySelector('.bace-demo-card'), title:dlg.querySelector('h2'), copy:dlg.querySelector('p'),
      location:dlg.querySelector('.bace-demo-location'),example:dlg.querySelector('.bace-demo-example'), count:dlg.querySelector('.bace-demo-count'), back:dlg.querySelector('[data-tour="back"]'), next:dlg.querySelector('[data-tour="next"]')
    };
  }
  function fitWithin(card,target){
    return card.bottom<=target.top||card.top>=target.bottom||card.right<=target.left||card.left>=target.right;
  }
  const visible = el => {
    if(!el||el.closest('[hidden],[aria-hidden="true"]'))return false;
    if(el.closest('.bace-hub-reveal[inert]'))return false;
    const r=el.getBoundingClientRect(), css=getComputedStyle(el);
    return r.width>1&&r.height>1&&css.visibility!=='hidden'&&Number(css.opacity)!==0;
  };
  function renderedGuidance(step,target){
    if(!target&&(step.live||step.requiresTarget))return {copy:'This control is not available here right now. Select a class with students in Attendance to see it.',example:[]};
    if(!step.live)return {copy:step.copy,example:step.example};
    const rail=target.querySelector('.preach-swipe-rail.is-'+step.live);
    if(!rail)return {copy:'This action is not available for this class or account.',example:[]};
    const labels=Array.from(rail.children).map(n=>n.getAttribute('aria-label')||n.getAttribute('title')).filter(Boolean).filter(l=>l!=='No phone number');
    const direction=rail.getAttribute('data-demo-swipe');
    const copy=direction&&['left','right'].includes(direction)?step.copy.replace(/Swipe (left|right)/,'Swipe '+direction):step.copy;
    return {copy,example:step.title==='Note the response'?step.example:labels};
  }
  function place(){
    if(!state||!ui.dlg.open)return;
    const step=state.steps[state.step], ctx=get(), matched=(!step.route||step.route===ctx?.route);
    if(matched&&step.hub)ctx?.setHub?.(step.hub);
    const target=matched&&step.target.split(',').map(sel=>[...document.querySelectorAll(sel)].find(visible)).find(Boolean);
    if(matched&&(step.live||step.requiresTarget)){
      const active=renderedGuidance(step,target);
      ui.copy.textContent=active.copy;ui.example.hidden=!active.example?.length;ui.example.textContent=active.example?.join('  /  ')||'';
    }
    const viewport=window.visualViewport;
    const winW=viewport?.width||innerWidth,winH=viewport?.height||innerHeight,edge=12;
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
    let spotRect;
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
      spotRect={left,right,top,bottom};
      Object.assign(ui.spot.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});
      if(fits){
        x=clamp(center-cardWidth/2,edge,winW-edge-cardWidth);
        y=below?bottom+gap:top-cardHeight-gap;
      }else if(y<bottom&&y+cardHeight>top){
        const opposite=Math.max(edge,pageTop);
        if(opposite+cardHeight<=top)y=opposite;
        else if(bottom+8+cardHeight<=winH-edge)y=bottom+8;
        else ui.spot.hidden=true;
      }
    }
    x=clamp(x,edge,winW-cardWidth-edge); y=clamp(y,edge,winH-cardHeight-edge);
    const cardRect={left:x,top:y,right:x+cardWidth,bottom:y+cardHeight};
    if(spotRect&&!fitWithin(cardRect,spotRect))ui.spot.hidden=true;
    if(spotRect&&!ui.spot.hidden){
      ui.arrowPath.setAttribute('d',arrowPath(cardRect,spotRect));
      ui.arrow.hidden=false;
    }
    ui.dlg.classList.toggle('has-spot',!ui.spot.hidden);
    ui.card.style.left=x+'px';
    ui.card.style.top=y+'px';
  }
  const enqueuePlace=()=>{if(state&&!frame)frame=requestAnimationFrame(()=>{frame=0;place();});};
  function activate(index){
    const before=get();
    if(!state||!before||before.token!==state.ctx.token){finish(false);return;}
    const step=state.steps[index];
    state.step=index;state.target=null;state.adjusted=null;
    ui.spot.hidden=true;ui.arrow.hidden=true;ui.dlg.classList.toggle('has-spot',false);
    ui.title.textContent=step.title;ui.copy.textContent=step.copy;
    ui.location.textContent=stepLocation(step).join(' › ');
    ui.example.hidden=!step.example?.length;
    ui.example.textContent=step.example?.join('  /  ')||'';
    ui.count.textContent='BACE Demo \u00b7 '+(index+1)+' of '+state.steps.length;
    ui.back.hidden=index===0;
    ui.next.textContent=index+1===state.steps.length?'Done':step.next||'Next';
    ui.title.focus({preventScroll:true});
    if(step.route&&(before.route!==step.route||(step.tab&&(before.batchTab!==step.tab||(step.classTab&&before.classTab!==step.classTab)))||(step.calView&&step.calView!==before.calView)||step.directory||step.stock||(step.adminTab&&step.adminTab!==before.adminTab)||before.demoMenu))before.navigate(step.route,step.tab,step.classTab,{calView:step.calView,directory:step.directory,adminTab:step.adminTab,stock:step.stock});
    if(step.showMenu)before.showMenu?.();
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
      if(ctx.route!==previous.origin||ctx.batchTab!==previous.ctx.batchTab||ctx.classTab!==previous.ctx.classTab||ctx.demoMenu||ctx.calView!==previous.ctx.calView||ctx.adminTab!==previous.ctx.adminTab)ctx.navigate(previous.origin,previous.ctx.batchTab,previous.ctx.classTab,{calView:previous.ctx.calView,adminTab:previous.ctx.adminTab});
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
    state={ctx,steps:buildSteps(ctx,detailed),step:0,target:null,origin:ctx.route,trigger:document.activeElement};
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
  window.BaceDemo={update,replay:()=>{const ctx=get();if(ctx&&!ctx.blocked)launch(ctx,true);}};
  addEventListener('hashchange',update);
  addEventListener('resize',enqueuePlace);
  addEventListener('online',update);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)update();});
  addEventListener('scroll',enqueuePlace,{capture:true,passive:true});
  window.visualViewport?.addEventListener('resize',enqueuePlace);
  update();
})();
