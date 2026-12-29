import assert from 'node:assert/strict';
import test from 'node:test';
import {deliveriesDueToday} from '../../central/deadline-reminders.mjs';

const job = (id, stage, due_on, billing_kind='task') => ({id,stage,due_on,billing_kind});

test('lembra tarefas mensais e freelas não concluídos exclusivamente no dia da entrega',()=>{
  const jobs=[job('mensal','editing','2026-12-29'), job('freela','confirmed','2026-12-29','freelance'),
    job('entregue','delivered','2026-12-29'), job('cancelado','canceled','2026-12-29'),
    job('ontem','editing','2026-12-28'), job('amanhã','editing','2026-12-30'), job('sem prazo','editing',null)];
  assert.deepEqual(deliveriesDueToday(jobs,new Date('2026-12-29T15:00:00Z')).map(row=>row.id),['mensal','freela']);
});

test('muda o dia pelo horário de Sergipe e não pela data UTC',()=>{
  const jobs=[job('dezembro','capture','2026-12-31'),job('janeiro','editing','2027-01-01')];
  assert.equal(deliveriesDueToday(jobs,new Date('2027-01-01T02:59:59Z'))[0].id,'dezembro');
  assert.equal(deliveriesDueToday(jobs,new Date('2027-01-01T03:00:00Z'))[0].id,'janeiro');
});
