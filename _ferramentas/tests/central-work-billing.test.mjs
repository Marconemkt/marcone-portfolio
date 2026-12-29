import test from 'node:test';
import assert from 'node:assert/strict';
import {jobBilling, billingStatuses, financeLists} from '../../central/work-billing.mjs';

const current='2026-12-29';

test('tarefa entregue de contrato mensal não guarda valor nem data de cobrança',()=>{
  assert.deepEqual(jobBilling('task','delivered','500,00','2026-11-30',null,current),
    {billing_kind:'task',agreed_cents:null,delivered_on:null});
});

test('freela guarda o combinado e só usa data de entrega quando entregue',()=>{
  assert.deepEqual(jobBilling('freelance','editing','450,50','2026-11-30',null,current),
    {billing_kind:'freelance',agreed_cents:45050,delivered_on:null});
  assert.deepEqual(jobBilling('freelance','delivered','450,50','2026-11-30',null,current),
    {billing_kind:'freelance',agreed_cents:45050,delivered_on:'2026-11-30'});
  for (const date of ['', '2026-11-31', '2026-12-30']) {
    assert.throws(()=>jobBilling('freelance','delivered','450,50',date,null,current),/data/);
  }
  assert.throws(()=>jobBilling('freelance','delivered','0,00',current,null,current),/valor/);
});

test('olhinho preserva o valor salvo se não for digitado um novo',()=>{
  assert.equal(jobBilling('freelance','delivered','',current,45050,current).agreed_cents,45050);
  assert.throws(()=>jobBilling('freelance','delivered','inválido',current,45050,current),/valor/);
});

test('ignora cancelados e despesas; recebido prevalece sobre pendente',()=>{
  const statuses=billingStatuses([
    {job_id:'a',direction:'income',state:'settled'}, {job_id:'a',direction:'income',state:'pending'},
    {job_id:'b',direction:'income',state:'pending'}, {job_id:'c',direction:'income',state:'canceled'},
    {job_id:'d',direction:'expense',state:'settled'},
  ]);
  assert.deepEqual([...statuses],[['a','Recebido'],['b','A receber']]);
});

test('Movimentações só recebe lançamentos realizados; pendências respeitam a data de entrega',()=>{
  const sample={amount_cents:50000,entry_on:'2026-11-29'};
  const job={...sample,id:1,state:'pending',direction:'income',job_receivable:true};
  const rows=[job,{...sample,id:2,state:'pending',direction:'expense'},
    {...sample,id:3,state:'settled',direction:'income'}, {...sample,id:4,state:'canceled',direction:'income'},
    {...sample,id:5,state:'canceled',direction:'income',job_receivable:true}];
  const ids=lists=>Object.fromEntries(Object.entries(lists).map(([key,rows])=>[key,rows.map(r=>r.id)]));
  assert.deepEqual(ids(financeLists(rows,'2026-11')),{settled:[3],receivable:[1],payable:[2],canceled:[4]});
  job.state='settled';job.entry_on='2026-12-04';
  assert.deepEqual(ids(financeLists(rows,'2026-11')),{settled:[3],receivable:[],payable:[2],canceled:[4]});
  assert.deepEqual(ids(financeLists(rows,'2026-12')),{settled:[1],receivable:[],payable:[],canceled:[]});
});
