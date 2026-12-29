import test from 'node:test';
import assert from 'node:assert/strict';
import {jobBilling, billingStatuses} from '../../central/work-billing.mjs';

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
