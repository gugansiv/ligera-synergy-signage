import assert from 'node:assert/strict';
import test from 'node:test';
import {limitPublicRequest} from '../lib/rate-limit.js';

test('public request limits are shared through storage and reset at the next window',async()=>{
 const items=new Map(),headers=new Map();
 const req={headers:{'x-vercel-forwarded-for':'192.0.2.1'}};
 const res={setHeader:(name,value)=>headers.set(name,value)};
 const store={
   get:async key=>items.has(key)?{stream:items.get(key),blob:{etag:'current'}}:null,
   put:async (key,value,options)=>{
     assert.equal(options.access,'private');
     assert.equal(options.ifMatch,items.has(key)?'current':undefined);
     items.set(key,value);
   }
 };
 for(let i=0;i<5;i++)await limitPublicRequest(req,res,'support',store,1000);
 await assert.rejects(limitPublicRequest(req,res,'support',store,1000),{status:429});
 assert.equal(headers.get('Retry-After'),'599');
 await limitPublicRequest(req,res,'support',store,600000);
});
