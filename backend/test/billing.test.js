import test from 'node:test';
import assert from 'node:assert/strict';
import { amountToConfirm, calculateFee, invoiceFor } from '../src/billing.js';
const hourly={mode:'hourly',firstHourFee:5000,nextHourFee:3000,flatFee:10000,graceMinutes:5};
test('hourly fee handles grace and rounds subsequent hours',()=>{
 const start='2026-12-23T08:00:00Z';
 assert.equal(calculateFee(start,'2026-12-23T08:05:00Z',hourly).amount,0);
 assert.equal(calculateFee(start,'2026-12-23T08:06:00Z',hourly).amount,5000);
 assert.equal(calculateFee(start,'2026-12-23T09:01:00Z',hourly).amount,8000);
});
test('flat price and paid invoice snapshot remain stable',()=>{
 const session={id:12,full_name:'Demo',card_uid:'3A AB 26 35',checked_in_at:'2026-12-23T08:00:00Z',checked_out_at:'2026-12-23T09:00:00Z'};
 const flat={...hourly,mode:'flat'};
 assert.equal(calculateFee(session.checked_in_at,session.checked_out_at,flat).amount,10000);
 const invoice=invoiceFor(session,flat,{status:'paid',amount:7000,method:'cash',paid_at:'2026-12-23T09:01:00Z'});
 assert.equal(invoice.amount,7000);
 assert.equal(invoice.paymentStatus,'paid');
});
test('a reported transfer keeps its amount when the price changes',()=>{
 const session={checked_in_at:'2026-12-23T08:00:00Z',checked_out_at:'2026-12-23T09:00:00Z'};
 const flat={...hourly,mode:'flat'};
 assert.equal(amountToConfirm(session,{status:'pending_confirm',amount:5000},flat),5000);
 assert.equal(amountToConfirm(session,undefined,flat),10000);
});
