const assert = require('node:assert/strict');
const Module = require('node:module');
const express = require('express');
const original = Module._load;
let ops = 0;
const existing = { customId: 'dp3', name: 'Morning Program', status: 'Active' };
const roles = { leader: ['area_leader', 'approved'], member: ['devotee', 'approved'], pending: ['admin', 'pending_approval'], internal: ['internal_manager', 'approved'], oc: ['coordinator', 'approved'], preaching: ['preaching_manager', 'approved'] };
Module._load = function(id, parent, ...rest) {
  if (parent?.filename?.endsWith('departmentRoutes.js')) {
    if (id === '../models') return { Department: {
      find: () => ({ sort: async () => [existing] }),
      findOne: async filter => filter.customId==='dp3'?existing:filter.customId==='preach'?{category:'Preaching',status:'Active'}:null,
      exists: async filter => filter.$or.some(({name,customId}) => name === existing.name || customId === existing.customId),
      create: async data => { ops++; return data; },
      findOneAndUpdate: async (_, update) => { ops++; return { ...existing, ...update.$set }; }
    } };
    if (id === '../middleware/auth') return { protect: (req, res, next) => {
      const role = roles[req.headers.authorization?.split(' ')[1]];
      if (!role) return res.sendStatus(401);
      req.user = { role: role[0], approvalStatus: role[1] };
      next();
    } };
  }
  return original.call(this, id, parent, ...rest);
};
const app = express();
app.use(express.json());
app.use('/api/departments', require('../routes/departmentRoutes'));
Module._load = original;
const server = app.listen(0, '127.0.0.1', async () => {
  const base = 'http://127.0.0.1:' + server.address().port + '/api/departments';
  const send = (method, path, who, body) => fetch(base + path, {
    method, headers: { ...(who ? { Authorization: 'Bearer ' + who } : {}), 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body)
  });
  try {
    process.env.JWT_SECRET = 'fixture-configured';
    const get = await send('GET', '');
    assert.match(get.headers.get('cache-control'), /no-store/);
    assert.deepEqual((await get.json()).departments, [existing]);
    for (const [who, code] of [[null, 401], ['member', 403], ['pending', 403]]) {
      assert.equal((await send('PUT', '/dp3', who, {status:'Inactive'})).status, code);
    }
    assert.equal((await send('POST', '/sync', 'leader', {departments:[existing]})).status, 410);
    assert.equal((await send('POST', '', 'leader', {...existing, status:'Inactive'})).status, 409);
    assert.equal(ops, 0);
    assert.equal((await send('PUT','/dp3','internal',{name:'New name'})).status,200);
    assert.equal((await send('PUT','/dp3','oc',{reportFreq:'Weekly'})).status,200);
    assert.equal((await send('PUT','/dp3','preaching',{name:'No'})).status,403);
    assert.equal((await send('PUT','/preach','internal',{name:'No'})).status,404);
    assert.equal((await send('PUT','/dp3','oc',{status:'Archived'})).status,403);
    assert.equal((await send('POST','','internal',{name:'No'})).status,403);
    assert.equal((await send('DELETE','/dp3','oc')).status,403);
    const updated = await send('PUT', '/dp3', 'leader', {status:'Archived'});
    assert.equal((await updated.json()).department.status, 'Archived');
    assert.equal((await send('POST', '', 'leader', {id:'dp4',name:'New Department'})).status, 201);
    assert.equal(ops, 4);
    console.log('PASS: stale bulk sync, duplicate create and unauthorized writes cannot change shared department statuses.');
  } catch (err) { console.error(err); process.exitCode = 1; }
  finally { server.close(); server.closeAllConnections(); }
});