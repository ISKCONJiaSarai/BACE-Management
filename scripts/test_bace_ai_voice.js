const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const h=fs.readFileSync('public/index.html','utf8'),start=h.indexOf('      function normalizeBaceVoice('),end=h.indexOf('      function startVoice(',start);
assert(start>=0&&end>start);
const DB={batches:[{name:'Gita for Life',access:{view:true}},{name:'Arjun Sabha',access:{view:false}}]};
const context={DB}; vm.createContext(context);
vm.runInContext(h.slice(start,end)+'\nthis.normalize=normalizeBaceVoice;',context);
assert.equal(context.normalize('Who has duty worship tomorrow?').text,'Who has Deity worship tomorrow?');
assert.equal(context.normalize('Show Geeta four Life attendance').text,'Show Gita for Life attendance');
assert.equal(context.normalize('Show Arjun Sava attendance').text,'Show Arjun Sava attendance');
assert.equal(context.normalize('Student progress and java rounds').text,'Student progress and japa rounds');
assert.equal(context.normalize('I write Java and work four days').text,'I write Java and work four days');
assert.equal(context.normalize('Who can take the duty or cleaning tomorrow?').clarify,'Which roster did you mean: Deity or Cleaning?');
assert(h.includes('showVoiceTranscript(corrected.text)')&&h.includes('handleQuestion(corrected.text,true)'));
console.log('PASS: BACE voice corrections are contextual, permission-scoped and conservative.');

assert.equal(context.normalize('Who has DT tomorrow?').text,'Who has Deity tomorrow?');
assert.equal(context.normalize('Who is on D T seva today?').text,'Who is on Deity seva today?');
assert.equal(context.normalize('The initials DT').text,'The initials DT');
