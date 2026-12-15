import test from 'node:test';
import assert from 'node:assert/strict';
import {checkPassword} from '../lib/auth.js';
import {passwordKey} from '../lib/password.js';

test('admin verification uses the configured scrypt hash and fails closed on invalid configuration',async()=>{
 const salt='ab'.repeat(16);
 process.env.SIGNAGE_PASSWORD='legacy';
 process.env.SIGNAGE_ADMIN_HASH=salt+':'+(await passwordKey('correct password',salt)).toString('hex');
 assert.equal(await checkPassword('correct password'),true);
 assert.equal(await checkPassword('legacy'),false);
 process.env.SIGNAGE_ADMIN_HASH='invalid';
 await assert.rejects(checkPassword('legacy'),{status:503});
 delete process.env.SIGNAGE_ADMIN_HASH;
 assert.equal(await checkPassword('legacy'),true);
 delete process.env.SIGNAGE_PASSWORD;
 await assert.rejects(checkPassword('legacy'),{status:503});
});
