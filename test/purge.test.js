import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmPurge,eraseBusinessFiles} from '../lib/purge.js';
import {manageBusiness} from '../lib/crm.js';
import {resolveStudio} from '../lib/studios.js';
const id='11111111-1111-4111-8111-111111111111';
const other='22222222-2222-4222-8222-222222222222';

test('purge needs a deleted business and exact name and blocks restore while pending',()=>{
 const owner={studio:id,founder:true,business:'Sample shop',status:'active'};
 const cmd={id,confirmation:owner.business};
 assert.throws(()=>confirmPurge([owner],cmd));
 owner.status='deleted';
 assert.throws(()=>confirmPurge([owner],{...cmd,confirmation:'wrong'}));
 assert.throws(()=>confirmPurge([owner],{...cmd,id:'cafe'}));
 confirmPurge([owner],cmd).purging=true;
 assert.throws(()=>manageBusiness([owner],{id,action:'restore'}));
 assert.throws(()=>resolveStudio([owner],'admin',id),{status:410});
});

test('a partial purge resumes and preserves other tenants and unclaimed pairing codes',async()=>{
 const files=new Map();
 for(const tenant of [id,other]){
   for(const name of ['businesses/'+tenant+'/workspace.json','media/'+tenant+'/one','reports/'+tenant+'~removed.json','status/'+tenant+'~removed.json','pairing/'+tenant])files.set(name,{studio:tenant});
 }
 files.set('pairing/new',{});
 const original=new Map(files);
 let failOnce=true;
 const store={
   list:async({prefix})=>({blobs:[...files.keys()].filter(k=>k.startsWith(prefix)).map(pathname=>({pathname,etag:'v1'}))}),
   get:async key=>({stream:JSON.stringify(files.get(key))}),
   del:async keys=>{
     if(failOnce&&Array.isArray(keys)&&keys[0].startsWith('media/')){failOnce=false;throw Error('temporary storage error');}
     for(const k of [].concat(keys))files.delete(k);
   }
 };
 await assert.rejects(eraseBusinessFiles(id,store),/temporary/);
 await eraseBusinessFiles(id,store);
 assert.deepEqual([...files],[...original].filter(([k])=>!k.includes(id)));
});

test('default business purge removes legacy accounts and own files while retaining platform administration',async()=>{
 const {remainingAccounts}=await import('../lib/purge.js');
 const record={system:true,studio:'cafe',status:'deleted',business:'Ligera Synergy'};
 const users=[record,{username:'legacy'},{studio:'cafe',username:'team'},{studio:id,founder:true,business:'Other'}];
 assert.equal(confirmPurge(users,{id:'cafe',confirmation:record.business}),record);
 const remaining=remainingAccounts(users,'cafe');
 assert.equal(remaining.length,2);
 assert.equal(resolveStudio(remaining,'admin').platformOnly,true);
 assert.equal(resolveStudio(remaining,'admin',id).business,'Other');
 assert.throws(()=>manageBusiness(remaining,{id:'cafe',action:'restore'}));
 const files=new Map([['studio/workspace.json',{}],['studio/accounts.json',{}],['reports/'+id+'.json',{}],['status/'+other+'~'+id+'.json',{}],['pairing/held',{studio:id}],['pairing/local',{screen:id}],['media/'+other+'/'+id+'.mp4',{}]]);
 const media=new Map([['media/'+id+'.mp4',{}],['media/'+other+'/'+id+'.mp4',{}]]);
 const store={publicMediaToken:'sample',
   list:async({prefix,token})=>({blobs:[...(token?media:files).keys()].filter(k=>k.startsWith(prefix)).map(pathname=>({pathname}))}),
   get:async k=>({stream:JSON.stringify(files.get(k))}),
   del:async(keys,opt)=>[].concat(keys).forEach(k=>(opt?.token?media:files).delete(k))
 };
 await eraseBusinessFiles('cafe',store);
 assert.deepEqual([...files.keys()],['studio/accounts.json','status/'+other+'~'+id+'.json','pairing/held','media/'+other+'/'+id+'.mp4']);
 assert.deepEqual([...media.keys()],['media/'+other+'/'+id+'.mp4']);
});

test('confirmation matches the current directory name on legacy default businesses',()=>{
 const record={studio:'cafe',system:true,business:'Bon Appetit Café',status:'deleted'};
 for(const confirmation of ['Ligera Synergy',' Ligera\u00a0Synergy  ']){
   assert.equal(confirmPurge([record],{id:'cafe',confirmation}),record);
 }
 for(const confirmation of [record.business,'','Ligera',undefined]){
   assert.throws(()=>confirmPurge([record],{id:'cafe',confirmation}));
 }
 const shop={studio:id,founder:true,business:'My Café',status:'deleted'};
 assert.equal(confirmPurge([shop],{id,confirmation:'My Cafe\u0301'}),shop);
 assert.throws(()=>confirmPurge([shop],{id,confirmation:'Ligera Synergy'}));
});
