import assert from 'node:assert/strict';
import test from 'node:test';
import {session} from '../lib/auth.js';
import {prepareBrowserSession,endBrowserSession} from '../lib/browser-session.js';
import {checkAdministratorCode} from '../lib/admin-mfa.js';

test('browser session stays in a protected cookie and logout revokes it',async()=>{
 process.env.SIGNAGE_SECRET='test-secret';
 const headers=new Map(), revoked=new Set();
 const res={setHeader:(name,value)=>headers.set(name,value),json:value=>value};
 const token=session();
 await prepareBrowserSession({headers:{'x-studio-browser':'1'}},res);
 assert.equal(res.json({token}).token,'browser');
 const cookie=headers.get('Set-Cookie');
 assert.match(cookie,/Secure; HttpOnly; SameSite=Strict/);
 const req={headers:{'x-studio-browser':'1',cookie:cookie.split(';')[0]}};
 const read=async key=>revoked.has(key);
 await prepareBrowserSession(req,res,{read});
 await endBrowserSession(req,res,async key=>revoked.add(key));
 assert.match(headers.get('Set-Cookie'),/Max-Age=0/);
 await assert.rejects(prepareBrowserSession(req,res,{read}),{status:401});
});
test('administrator TOTP matches the RFC test seed at the expected time',()=>{
 process.env.SIGNAGE_ADMIN_TOTP_KEY=Buffer.from('12345678901234567890').toString('hex');
 assert.equal(checkAdministratorCode('287082',59000),true);
 assert.equal(checkAdministratorCode('287082',120000),false);
 assert.equal(checkAdministratorCode('',59000),false);
});
