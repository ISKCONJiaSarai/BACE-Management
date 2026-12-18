const {protect,getAdminEmails,isBaceAdminEmail,isSuryaEmail}=require('./auth');
const id=x=>String(x?._id||x||'');
const validRef=x=>typeof x==='string'&&/^[\w-]{1,100}$/.test(x);
const byRef=x=>/^[a-f0-9]{24}$/i.test(x)?{$or:[{_id:x},{customId:x}]}:{customId:x};
const active=b=>b?.status==='Active';
function rights(user,dev,batch){
 const did=id(dev), email=String(user?.email||'').trim().toLowerCase();
 const enabled=!!user&&user.active!==false&&user.approvalStatus==='approved';
 const privileged=enabled&&(['admin','counsellor','co_director','assistant_director'].includes(user.role)||getAdminEmails().includes(email)||isBaceAdminEmail(email)||isSuryaEmail(email));
 const leader=enabled&&(privileged||['area_leader','coordinator','preaching_manager'].includes(user.role));
 const matches=x=>!!did&&id(x)===did;
 const coordinator=enabled&&(matches(batch?.coordinator)||matches(batch?.incharge));
 const assigned=enabled&&(coordinator||matches(batch?.secretary)||(batch?.facilitators||[]).some(matches));
 const listed=enabled&&(active(batch)||leader||coordinator);
 const view=enabled&&(privileged||(active(batch)&&(leader||assigned)));
 return {listed,view,edit: view&&(leader||assigned), manage:privileged, manageTeam:privileged||(view&&active(batch)&&user.role==='preaching_manager'), report:view&&(leader||coordinator), configure:view&&(leader||coordinator), privileged};
}
function scopes(user,dev,batches,key='view'){
 const out=new Set();
 for(const b of batches)if(rights(user,dev,b)[key]) for(const value of [id(b),b.customId])if(value)out.add(value);
 return [...out];
}
const requireApproved=[(req,res,next)=>{
 res.set('Cache-Control','private, no-store');
 return process.env.JWT_SECRET?next():res.sendStatus(503);
},protect,(req,res,next)=>req.user.active!==false&&req.user.approvalStatus==='approved'?next():res.sendStatus(403)];
module.exports={id,validRef,byRef,active,rights,scopes,requireApproved};
