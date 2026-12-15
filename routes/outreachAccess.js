const {Batch}=require('../models');
const {id,scopes,rights,requireApproved}=require('../middleware/preachingAccess');
const stable=d=>[id(d),d?.customId].filter(Boolean);
const unscoped={$or:[{batch:''},{batch:null}]};
const both=(...filters)=>({$and:filters});
async function loadOutreachAccess(req,res,next){
 try{
  const batches=await Batch.find().lean();
  const allowed=scopes(req.user,req.devotee,batches);
  const role=req.user.role, global=rights(req.user,req.devotee).manage||['preaching_manager','area_leader'].includes(role);
  const staff=global||allowed.length>0;
  const care=global||role==='care_manager';
  const person=[...new Set([...stable(req.devotee),id(req.user)].filter(Boolean))];
  const scoped={batch:{$in:allowed}};
  req.outreach={global,staff,care,person,allowed,
   contacts:global?{$or:[scoped,unscoped]}:{$or:[scoped,both(unscoped,{owner:{$in:person}})]},
   followups:{$or:[
    both({kind:'Preaching'},{$or:[scoped,global?unscoped:both(unscoped,{assigned:{$in:person}})]}),
    both({kind:'Care'},care?{}:{assigned:{$in:person}})
   ]},
   allows(row,mode){
    if(mode==='followup'&&row?.kind==='Care')return care||person.includes(row.assigned);
    if(row?.batch)return allowed.includes(String(row.batch));
    const owner=mode==='followup'?row.assigned:row.owner;
    return staff&&(global||person.includes(owner));
   }
  };
  next();
 }catch(e){next(e)}
}
module.exports={both,guard:[...requireApproved,loadOutreachAccess]};
