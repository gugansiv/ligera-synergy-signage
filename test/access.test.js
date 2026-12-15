import test from 'node:test';
import assert from 'node:assert/strict';
import {requireAccess} from '../lib/studios.js';
import {requiredAccess,allAccess} from '../lib/access.js';
test('editing grants are independent, legacy managers keep access, and owners have all operational grants',()=>{
 for(const grant of allAccess){
   assert.doesNotThrow(()=>requireAccess({role:'owner',permissions:[]},grant));
   assert.doesNotThrow(()=>requireAccess({global:true},grant));
   assert.doesNotThrow(()=>requireAccess({role:'manager'},grant));
   assert.throws(()=>requireAccess({role:'manager',permissions:[]},grant),{status:403});
 }
 const media={role:'manager',permissions:['media']};
 requireAccess(media,requiredAccess('remove','asset'));
 for(const [action,kind] of [['remove','screen'],['remove','playlist'],['pair'],['program'],['report']]){
   assert.throws(()=>requireAccess(media,requiredAccess(action,kind)),{status:403});
 }
});
