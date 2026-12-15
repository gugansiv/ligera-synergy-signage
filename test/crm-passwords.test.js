import test from 'node:test';
import assert from 'node:assert/strict';
import {businessCRM} from '../src/crm.js';

test('CRM password changes stay scoped to the chosen business and account',async()=>{
 const calls=[];
 const users=[{id:'owner',username:'owner1',founder:true,enabled:true},{id:'employee',username:'staff1',enabled:false}];
 let submit;
 const api=async(path,command,studio)=>{
   if(path==='studios')return {studios:[{id:'chosen',name:'Example',crm:{},history:[],status:'active'}]};
   calls.push({path,command,studio});return {users,version:'snapshot'};
 };
 const host={isConnected:true,querySelector:()=>({})};
 const crm=businessCRM({api,esc:String,btn:()=>'',label:(_,field)=>field,
   form:(_,fields,button,fn)=>{assert.match(fields,/Business owner/);assert.match(fields,/Employee · Disabled/);submit=fn;},
   modal:{close(){}},notice(){}});
 await crm.show({querySelector:()=>host});
 await crm.passwords('chosen');
 const data=new Map([['password','a-long-test-password'],['confirmation','mismatch']]);
 for(const account of users){
   data.set('account',account.id);data.set('confirmation','mismatch');
   const count=calls.length;await assert.rejects(submit(data),/must match/);assert.equal(calls.length,count);
   data.set('confirmation',data.get('password'));await submit(data);
   assert.deepEqual(calls.at(-1),{path:'accounts',studio:'chosen',command:{action:'password',id:account.id,password:data.get('password'),version:'snapshot'}});
 }
});
