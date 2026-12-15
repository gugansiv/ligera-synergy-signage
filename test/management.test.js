import test from 'node:test';
import assert from 'node:assert/strict';
import {update} from '../lib/model.js';
test('edits preserve references and removals protect playback dependencies',()=>{
 const state={assets:[{id:'a',mime:'text/plain',name:'Offer',text:'Hello'}],playlists:[{id:'p',items:[{asset:'a'}],name:'Lunch'}],screens:[{id:'s',name:'Front',group:'Bar',playlist:'p',rules:[]}]};
 const edit=cmd=>update(state,cmd,'new');
 const remove=(kind,id)=>edit({action:'remove',kind,id});
 edit({action:'editScreen',id:'s',name:'Counter',location:'Café'});
 edit({action:'renameGroup',id:'Bar',name:'Main'});
 edit({action:'notice',id:'a',name:'Offer',text:'Lunch starts now'});
 assert.equal(state.assets[0].text,'Lunch starts now');
 assert.throws(()=>remove('asset','a'),/Lunch/);
 assert.throws(()=>remove('playlist','p'),/Counter/);
 remove('group','Main');
 assert.equal(state.screens[0].playlist,'p');
 edit({action:'clearProgram',id:'s'});
 remove('playlist','p');remove('asset','a');remove('screen','s');
 assert.deepEqual(state,{assets:[],screens:[],playlists:[]});
});
