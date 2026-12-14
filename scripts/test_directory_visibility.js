const assert=require('node:assert/strict');
const {getDirectoryDuplicateMap}=require('../routes/directoryVisibility');
const old=(_id,name,t,extra={})=>({_id,name,customId:'d_'+_id.padStart(6,'a'),appointment:'Devotee',createdAt:'2026-12-14T'+t+':30.000Z',...extra});
const rows=[old('1','Test Devotee','05:52'),old('2','test devotee ','06:14',{morningAttendance:{presentCount:14}}),
 old('3','Another Test','05:52'),old('4','Another Test','06:14'),old('5','Another Test','04:29',{phone:'fixture'}),
 old('6','Identical Name','05:52'),old('7','Identical Name','06:14',{email:'two@fixture.invalid'}),old('8','Identical Name','04:29',{email:'three@fixture.invalid'}),
 old('9','Later Name','12:00'),old('10','Later Name','12:10'),old('11','Unmatched','06:14')];
assert.deepEqual([...getDirectoryDuplicateMap(rows)],[['1','2'],['3','5'],['4','5']]);
assert.equal(getDirectoryDuplicateMap(rows,new Set(['1'])).get('2'),'1');
assert.equal(getDirectoryDuplicateMap(rows,new Set(['3'])).get('4'),undefined);
assert.equal(getDirectoryDuplicateMap(rows,new Set(['6','7'])).has('6'),false);
console.log('PASS: only the observed repeated import is consolidated; known accounts and distinct profiles are preserved.');