import assert from 'node:assert/strict';
import test from 'node:test';
import {hosting} from '../lib/hosting.js';
import {session} from '../lib/auth.js';
test('hosting metrics reject anonymous and business sessions',async()=>{
 process.env.SIGNAGE_SECRET='test-only-secret';
 await assert.rejects(hosting({headers:{},method:'GET'}),{status:401});
 const member=session(Date.now(),'member_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa_1');
 await assert.rejects(hosting({headers:{'x-access-token':member},method:'GET'}),{status:403});
 await assert.rejects(hosting({headers:{'x-access-token':session()},method:'POST'}),{status:405});
});
