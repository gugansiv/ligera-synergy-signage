import test from 'node:test';
import assert from 'node:assert/strict';
import {pairingCode} from '../src/pair-camera.js';
import QRCode from 'qrcode';
import decode from 'jsqr';
test('camera reads the display QR and accepts only a studio pairing link',()=>{
 const origin='https://studio.example',value=origin+'/#connect=ABCD2345';
 const qr=QRCode.create(value).modules;
 const width=(qr.size+8)*4,pixels=new Uint8ClampedArray(width*width*4).fill(255);
 for(let y=0;y<qr.size;y++)for(let x=0;x<qr.size;x++)if(qr.get(y,x)){
   for(let j=0;j<4;j++)for(let i=0;i<4;i++){const offset=4*((4*y+16+j)*width+4*x+16+i);pixels.fill(0,offset,offset+3);}
 }
 assert.equal(pairingCode(decode(pixels,width,width).data,origin),'ABCD-2345');
 for(const bad of [value.replace('studio.example','another.example'),value.replace('2345','0000'),'unrelated text'])assert.equal(pairingCode(bad,origin),null);
});
