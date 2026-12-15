import test from 'node:test';
import assert from 'node:assert/strict';
import {challenge,normalizeCode,validateChallenge,validateTicket} from '../lib/kiosk.js';

test('TV code can be typed with a hyphen and cannot redeem a device credential',()=>{
 const first=challenge(0),second=challenge(0);
 assert.equal(normalizeCode(first.code.slice(0,4)+'-'+first.code.slice(4).toLowerCase()),first.code);
 validateTicket(first.record,first.ticket);
 assert.throws(()=>validateTicket(first.record,second.ticket));
 assert.throws(()=>validateTicket(first.record,first.code));
 validateChallenge(first.record,599999);
 assert.throws(()=>validateChallenge(first.record,600000));
 assert.throws(()=>normalizeCode('INVALID!'));
});
