import test from 'node:test';
import assert from 'node:assert/strict';
import {manageBusiness,ensureActive} from '../lib/crm.js';
test('business deletion requires matching name, revokes sessions, retains data and can be restored',()=>{
 const users=[{id:'owner',studio:'one',business:'Shop',founder:true,version:1},{studio:'one',version:2},{studio:'two',version:1}];
 assert.throws(()=>manageBusiness(users,{id:'one',action:'delete',confirmation:'other'}));
 manageBusiness(users,{id:'one',action:'delete',confirmation:'Shop'});
 assert.throws(()=>ensureActive(users,'one'),{status:403});
 assert.deepEqual(users.map(u=>u.version),[2,3,1]);
 manageBusiness(users,{id:'one',action:'restore'});
 ensureActive(users,'one');
 assert.equal(users[0].history.length,2);
});
