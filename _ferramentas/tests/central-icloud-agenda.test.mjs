import assert from 'node:assert/strict';
import test from 'node:test';
import {groupAgenda, normalizeBusy, normalizePrivateAgenda} from '../../central/model.mjs';

const now = Date.parse('2026-12-30T18:00:00Z');
const snapshot = {
  checked_on:'2026-12-30', updated_at:'2026-12-30T17:55:00Z', days:{
    '2027-01-16':[
      {titulo:'Cobertura teste',inicio:'14:00',fim:'20:00',dia_inteiro:false},
      {titulo:' Reunião teste ',inicio:'15:00',fim:'16:00',dia_inteiro:false},
      {titulo:'',inicio:'16:00',fim:'17:00',dia_inteiro:false},
    ],
    '2027-01-17':[{titulo:'Evento de dia inteiro',inicio:'00:00',fim:'24:00',dia_inteiro:true}],
  },
};

test('agenda mantém nomes separados em compromissos do iCloud que se sobrepõem',()=>{
  const data=normalizePrivateAgenda(snapshot,now);
  const grouped=groupAgenda([{title:'Evento da Central',event_on:'2027-01-16',starts_at:'13:00:00'}],data.days,'2027-01');
  const items=grouped.get('2027-01-16');
  assert.deepEqual(items.map(i=>i.title??i.event.title),['Evento da Central','Cobertura teste','Reunião teste','']);
  assert.deepEqual(items.slice(1).map(i=>[i.start,i.end]),[['14:00','20:00'],['15:00','16:00'],['16:00','17:00']]);
  assert.equal(grouped.get('2027-01-17')[0].allDay,true);
});

test('agenda descarta snapshot desatualizado e aceita disponibilidade sem nomes como reserva',()=>{
  assert.equal(normalizePrivateAgenda(snapshot,now+27*3600000),null);
  assert.equal(normalizePrivateAgenda(null,now),null);
  const fallback=normalizeBusy({verificado:'2026-12-30',ocupado:{'2027-01-16':[['14:00','20:00']],'2027-01-17':'dia'}});
  const items=groupAgenda([],fallback.days,'2027-01');
  assert.deepEqual(items.get('2027-01-16'),[{kind:'busy',start:'14:00',end:'20:00'}]);
  assert.deepEqual(items.get('2027-01-17'),[{kind:'busy',start:'00:00',end:'24:00',allDay:true}]);
});
