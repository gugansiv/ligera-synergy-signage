import test from 'node:test';
import assert from 'node:assert/strict';
import {session,admin,screenKey,device} from '../lib/auth.js';
import {update,empty,currentList} from '../lib/model.js';
process.env.SIGNAGE_SECRET='test only';
test('four-hour sessions reject expired tokens and changed signatures',()=>{
 const token=session(0);admin({headers:{'x-access-token':token}},14399999);assert.throws(()=>admin({headers:{'x-access-token':token}},14400000));assert.throws(()=>admin({headers:{'x-access-token':token+'x'}},100));
});
test('one device cannot read another screen and rotation revokes old links',()=>{
 const s={id:'a',pairVersion:1},req={headers:{'x-screen-key':screenKey(s)}};device(req,s);assert.throws(()=>device(req,{...s,id:'b'}));s.pairVersion++;assert.throws(()=>device(req,s));
});
test('register, sequence, assign and schedule around midnight and summer time',()=>{
 const s=empty();update(s,{action:'asset',mime:'image/png',path:'media/00000000-0000-4000-8000-000000000001.png',name:'Menu'},'a');
 for(const id of ['l','override'])update(s,{action:'playlist',name:id,items:[{asset:'a',seconds:8}]},id);
 update(s,{action:'screen',name:'Till'},'s');const cmd={action:'publish',id:'s',playlist:'l',schedule:{playlist:'override',start:'22:00',end:'03:00'}};update(s,cmd);
 const active=t=>currentList(s.screens[0],new Date(t));assert.equal(active('2026-07-01T21:00:00Z'),'override');assert.equal(active('2026-07-02T02:00:00Z'),'l');assert.equal(active('2026-12-02T00:01:00Z'),'override');
 assert.throws(()=>update(s,{...cmd,playlist:'missing'}));assert.throws(()=>update(s,{action:'playlist',name:'bad',items:[{asset:'a',seconds:-1}]}));
});
test('group programs update current members together; overnight windows use the start date',()=>{
 const s=empty();s.playlists=[{id:'default'},{id:'offer'}];
 for(const id of ['a','b','c'])update(s,{action:'screen',name:id},id);
 update(s,{action:'group',name:'Counter',members:['a','b']});
 update(s,{action:'program',group:'Counter',playlist:'default',rules:[{playlist:'offer',days:[5],start:'22:00',end:'02:00',from:'2026-12-04',until:'2026-12-04'}]});
 for(const sc of s.screens.slice(0,2)){assert.equal(currentList(sc,new Date('2026-12-05T01:30:00Z')),'offer');assert.equal(currentList(sc,new Date('2026-12-05T02:00:00Z')),'default');}
 assert.equal(s.screens[2].playlist,null);
});
test('layout validation and legacy edits preserve saved presentation',()=>{
 const s=empty();update(s,{action:'notice',name:'Today',text:'Sunday roast'},'a');
 const cmd={action:'playlist',name:'Menu',items:[{asset:'a',seconds:5}]};
 const display={layout:'3a',side:'a',bottom:'a',ticker:'Lunch',fit:'contain',rotate:90};
 update(s,{...cmd,display},'p');update(s,{...cmd,id:'p'});assert.equal(s.playlists[0].display.ticker,'Lunch');
 assert.throws(()=>update(s,{...cmd,display:{...display,side:'missing'}},'bad'));
});
