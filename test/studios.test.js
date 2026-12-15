import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveStudio,workspacePath,playerStudio,validMedia} from '../lib/studios.js';
const a='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const users=[a,b].map(id=>({id,studio:id,founder:true,business:id,enabled:true,version:1}));
test('studio ownership, administrative switching and legacy accounts',()=>{
 const identity='member_'+a+'_1';
 assert.deepEqual(resolveStudio(users,identity),{global:false,studio:a,business:a,role:'owner'});
 assert.throws(()=>resolveStudio(users,identity,b),{status:403});
 assert.throws(()=>resolveStudio(users,identity,'cafe'),{status:403});
 assert.equal(resolveStudio(users,'admin',b).studio,b);
 assert.throws(()=>resolveStudio(users,'member_'+a+'_2'),{status:401});
 assert.equal(resolveStudio([{...users[0],studio:undefined,founder:false}],identity).studio,'cafe');
});
test('device routing and media paths are restricted to their studio',()=>{
 assert.equal(workspacePath(playerStudio(a)),'studio/workspace.json');
 assert.equal(workspacePath(playerStudio(a+'~'+b)),'businesses/'+a+'/workspace.json');
 assert.throws(()=>playerStudio('../'+a));
 assert.equal(validMedia(a,'media/'+a+'/'+b+'.png'),true);
 assert.equal(validMedia(b,'media/'+a+'/'+b+'.png'),false);
 assert.equal(validMedia('cafe','media/'+a+'/'+b+'.png'),false);
});
