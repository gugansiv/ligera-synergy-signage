import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceViews} from '../src/workspace-views.js';
const render=(screens,view)=>workspaceViews({state:{screens},esc:String,btn:(a,t,id)=>'<button data-action="'+a+'" data-id="'+id+'">'+t+'</button>',more:()=>'',seen:()=>'Online',listName:()=>'',currentList:()=>null}).screenList(view);
test('screens group existing rows and pair each display by its own id',()=>{
 const screens=[{id:'a',name:'Till',location:'Shop',group:'Front'},{id:'b',name:'Menu',location:'Shop'}];
 assert.doesNotMatch(render([],'Table'),/Group screens by|Pair this screen/);
 for(const mode of ['Table','Location','Group']){
   const html=render(screens,mode);
   for(const s of screens)assert.ok(html.includes('data-action="code" data-id="'+s.id+'">Pair this screen'));
   assert.ok(html.includes('value="'+mode+'" selected'));
   assert.equal(html.includes('Shop (2)'),mode==='Location');
   assert.equal(html.includes('Ungrouped (1)'),mode==='Group');
 }
});
