import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {ticketPath,applyTicket} from '../lib/support.js';
const owner={studio:randomUUID(),business:'Sample',author:'owner'},employee={...owner,author:'staff'},admin={...owner,global:true,author:'Platform support'};
test('owner and team threads, administrator resolution, reopen and retry',()=>{
 const id=randomUUID(),cmd={action:'create',id,requestId:id,subject:'Display',message:'No picture'};
 let t=applyTicket(owner,null,cmd);
 assert.equal(applyTicket(owner,t,cmd),t);
 t=applyTicket(employee,t,{action:'reply',requestId:randomUUID(),message:'HDMI connected'});
 assert.equal(t.messages[1].author,'staff');
 const resolve={action:'update',status:'Resolved',requestId:randomUUID(),message:'Updated the playlist'};
 assert.throws(()=>applyTicket(employee,t,resolve),{status:403});
 t=applyTicket(admin,t,resolve);assert.equal(t.status,'Resolved');
 t=applyTicket(employee,t,{action:'reply',requestId:randomUUID(),message:'Still blank'});assert.equal(t.status,'Open');
 const other={...owner,studio:randomUUID()};
 assert.notEqual(ticketPath(owner,id),ticketPath(other,id));
 assert.throws(()=>applyTicket(other,t,cmd),{status:404});
 assert.throws(()=>ticketPath(owner,'../another.json'));
});

test('a new ticket is writable when storage reports a missing blob using its SDK error class',async()=>{
 const {BlobNotFoundError}=await import('@vercel/blob');
 const {support}=await import('../lib/support.js');
 const id=randomUUID(),ctx={...owner},cmd={id,requestId:id,subject:'Connection',message:'Test message',action:'create'};
 let saved=null;
 const store={
   head:async()=>{if(!saved)throw new BlobNotFoundError();return {etag:'sample'};},
   get:async()=>saved?{stream:saved}:null,
   put:async(path,value,opt)=>{assert.equal(opt.allowOverwrite,false);saved=value;}
 };
 await support({method:'POST',query:{},body:cmd},ctx,store);
 await support({method:'POST',query:{},body:cmd},ctx,store);
 const ticket=await support({method:'GET',query:{id}},ctx,store);
 assert.equal(ticket.messages.length,1);
 assert.equal(ticket.subject,cmd.subject);
});

test('live thread returns only subsequent replies and unchanged queues skip content reads',async()=>{
 const {support}=await import('../lib/support.js');
 const id=randomUUID(),first=randomUUID(),last=randomUUID();
 const initial=applyTicket(owner,null,{action:'create',id,requestId:first,subject:'Player',message:'Help'});
 const t=applyTicket(admin,initial,{action:'update',requestId:last,status:'Resolved',message:'Fixed'});
 const path=ticketPath(owner,id);
 let reads=0;
 const store={get:async()=>{reads++;return {stream:JSON.stringify(t)};},list:async()=>({blobs:[{pathname:path,etag:'one'}]})};
 const fetch=query=>support({method:'GET',query},owner,store);
 const page=await fetch({});
 assert.equal((await fetch({version:page.version})).unchanged,true);
 assert.equal(reads,1);
 const delta=await fetch({id,after:first});
 assert.equal(delta.status,'Resolved');
 assert.deepEqual(delta.messages.map(m=>m.requestId),[last]);
 assert.equal((await fetch({id,after:last})).messages.length,0);
 assert.equal((await fetch({id,after:'unknown'})).id,id);
});

test('public tickets enter the private platform inbox with validated contact details',async()=>{
 const {publicTicket,support}=await import('../lib/support.js');
 const id=randomUUID(),body={id,business:'Example',name:'Alex',email:'a@example.com',phone:'020 0000 1234',subject:'Setup',message:'Help with my display',studio:owner.studio};
 let stored;
 const store={put:async(path,s,options)=>{assert.equal(path,'support/public/'+id+'.json');assert.equal(options.access,'private');stored=s;},get:async()=>({stream:stored})};
 await assert.rejects(publicTicket({headers:{},body:{...body,email:'bad'}},store));
 await publicTicket({headers:{},body},store);
 const req={method:'GET',query:{inbox:'public',id}};
 await assert.rejects(support(req,owner,store),{status:403});
 const t=await support(req,admin,store);
 assert.equal(t.contact.email,body.email);
 assert.equal(t.studio,'public');
});
