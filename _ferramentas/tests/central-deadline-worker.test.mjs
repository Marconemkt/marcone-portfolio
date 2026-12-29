import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const code=readFileSync(new URL('../../central/deadline-sw.js',import.meta.url),'utf8');
function loadWorker(windows=[]) {
  const handlers={}, shown=[], opened=[];
  const self={location:{origin:'https://conemaker.com.br'},addEventListener:(name,fn)=>handlers[name]=fn,
    registration:{showNotification:async(...args)=>shown.push(args)},
    clients:{matchAll:async()=>windows,openWindow:async url=>opened.push(url)}};
  vm.runInNewContext(code,{self,URL});
  const run=async(name,event)=>{let pending;handlers[name]({...event,waitUntil:result=>{pending=result;}});await pending;};
  return {handlers,shown,opened,run};
}

test('notificação não revela nome de trabalho ou cliente e o worker não intercepta o site',async()=>{
  const {handlers,shown,run}=loadWorker();
  assert.equal(handlers.fetch,undefined);
  await run('push',{data:{json:()=>({kind:'ignorar'})}});
  assert.equal(shown.length,0);
  await run('push',{data:{json:()=>({kind:'deadline',title:'Título privado'})}});
  await run('push',{data:{json:()=>({kind:'test'})}});
  assert.equal(shown[0][0],'Central coneMaker');
  assert.match(shown[0][1].body,/prazo de entrega hoje/);
  assert.doesNotMatch(JSON.stringify(shown),/Título privado/);
  assert.match(shown[1][1].body,/funcionando neste dispositivo/);
});

test('abrir notificação foca a Central ou abre só o endereço oficial da área privada',async()=>{
  let focused=false, closed=false;
  const event={notification:{close(){closed=true;}}};
  const one=loadWorker([{url:'https://conemaker.com.br/central/?v=1',focus:async()=>{focused=true;}}]);
  await one.run('notificationclick',event);
  assert.equal(focused&&closed,true);
  assert.deepEqual(one.opened,[]);
  const two=loadWorker([{url:'https://conemaker.com.br/',focus:()=>{throw Error('rota incorreta');}}]);
  await two.run('notificationclick',event);
  assert.deepEqual(two.opened,['https://conemaker.com.br/central/']);
});
