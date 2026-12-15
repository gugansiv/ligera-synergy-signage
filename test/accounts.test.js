import test from 'node:test';
import assert from 'node:assert/strict';
import {changeAccount} from '../lib/accounts.js';
import {resolveStudio} from '../lib/studios.js';
import {session,admin} from '../lib/auth.js';
test('manager credentials are separate, rotate on changes and cannot manage accounts',async()=>{
 process.env.SIGNAGE_SECRET='local-test';
 const users=[];
 await changeAccount(users,{action:'create',username:'Cafe.Team',password:'long-example-password'});
 const u=users[0];
 assert.equal(u.username,'cafe.team');
 assert.notEqual(u.hash,'long-example-password');
 const role='member_'+u.id+'_'+u.version;
 const req={headers:{'x-access-token':session(Date.now(),role)}};
 assert.equal(admin(req),role);
 assert.equal(resolveStudio(users,admin(req)).role,'manager');
 await assert.rejects(changeAccount(users,{action:'create',username:'CAFE.TEAM',password:'long-example-password'}),{status:409});
 await changeAccount(users,{action:'disable',id:u.id});
 assert.equal(u.enabled,false);
 await changeAccount(users,{action:'enable',id:u.id});
 await changeAccount(users,{action:'password',id:u.id,password:'new-long-password'});
 assert.equal(u.version,4);
});

test('registration requires owner email, telephone and username before saving',async()=>{
 const {register}=await import('../lib/accounts.js');
 const input={business:'Test',username:'owner',password:'test-password-123',phone:'+44 (7700) 900123',email:'owner@example.com'};
 for(const [key,value] of [['email',''],['email','bad@@example.com'],['phone',''],['phone','call me'],['phone','123'],['username','']]){
   await assert.rejects(register({...input,[key]:value}),{status:400});
 }
});
