import {amountToCents, brl, dayLabel, eventStates, eventTypes, financeChartData, financeStates, groupAgenda, jobsStages, monthGrid, monthLabel, normalizeBusy, normalizePrivateAgenda, shortDay, shortTime, stages, summarize, today, validDay, validTime} from './model.mjs?v=agenda-privada-1';
import {bindPeriodPicker, shiftMonth, weekdays} from './period-picker.mjs?v=agenda-1';
import {billingStatuses, financeLists, jobBilling} from './work-billing.mjs?v=saldo-a-receber-1';
import {contractTerms, existingMonthlyPayments, monthlyStatus, nextMonth} from './monthly-contracts.mjs?v=mensais-1';
import {deliveriesDueToday} from './deadline-reminders.mjs?v=prazos-1';
import {bindDeadlinePush} from './deadline-push.mjs?v=push-1';
import {bankMethod, bankMethods, c6BillMonth, cardBillView, installmentPlan, parseC6Bill} from './finance-accounts.mjs?v=contas-1';

const $ = id => document.getElementById(id);
const gate = $('gate'), app = $('app'), content = $('content'), editor = $('editor');
const loginForm = $('login'), recordForm = $('record-form'), saveButton = $('editor-save');
const tabs = [...document.querySelectorAll('[data-view]')];
const titles = {overview:'Visão geral', jobs:'Trabalhos', finance:'Financeiro', calendar:'Agenda'};
const specs = {
  jobs: {table:'central_jobs', singular:'trabalho', select:'id,title,client,stage,due_on,notes,created_at,billing_kind,agreed_cents,delivered_on'},
  finance: {table:'central_ledger', singular:'lançamento', select:'id,job_id,title,direction,state,amount_cents,entry_on,category,notes,is_freelance,month_only,job_receivable,contract_id,contract_month,monthly_paid_entry_id,payment_method'},
  card: {table:'central_card_items', singular:'compra no cartão',select:'id,source,title,category,purchased_on,bill_month,amount_cents,part_no,parts_total'},
  cardImport: {singular:'arquivo de fatura'},
  monthly: {table:'central_monthly_contracts', singular:'contrato mensal',select:'id,title,amount_cents,starts_on,ends_on,notes'},
  calendar: {table:'central_events', singular:'evento', select:'id,job_id,title,event_on,starts_at,ends_at,event_type,state,place,notes'},
};
const privacyToggle = $('toggle-amounts');
const deliveryReminders = $('delivery-reminders'), deliveryStatus = $('delivery-status');
const privacyKey = 'conemaker.central.hideAmounts';
function savedPrivacy() {
  try {return Boolean(privacyToggle)&&localStorage.getItem(privacyKey)==='1';} catch {return false;}
}
const state = {active:false, session:0, request:0, view:'overview', financeTab:'bank', month:today().slice(0,7), day:null, data:null, busy:new Map(), checked:null, busyError:false, busyNamed:false, edit:null, saving:false, hideAmounts:savedPrivacy()};
let supabase;
const deadlinePush=bindDeadlinePush(body=>supabase.functions.invoke('central-deadline-push',{body}));
function syncPrivacyToggle() {
  if (!privacyToggle) return;
  const label=state.hideAmounts?'Mostrar valores':'Ocultar valores';
  $('privacy-label').textContent=label;
  privacyToggle.title=label;
  $('privacy-slash').toggleAttribute('hidden',!state.hideAmounts);
}
syncPrivacyToggle();
privacyToggle?.addEventListener('click',()=>{
  state.hideAmounts=!state.hideAmounts;
  try {localStorage.setItem(privacyKey,state.hideAmounts?'1':'0');} catch { /* A escolha ainda vale nesta aba. */ }
  syncPrivacyToggle();
  $('privacy-status').textContent=state.hideAmounts?'Valores financeiros ocultos.':'Valores financeiros visíveis.';
  render();
});

function node(tag, className, ...children) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.append(...children.filter(value => value !== null && value !== undefined));
  return el;
}
function button(label, action, style = 'ghost') {
  const el = node('button',`button ${style}`,label);
  el.type = 'button';
  el.addEventListener('click', action);
  return el;
}
function feedback(id, message = '', error = false) {
  const el = $(id);
  el.textContent = message;
  el.classList.toggle('error', error);
}
const header = (title, details, action) => node('div','section-head',node('div','',node('h2','',title),details ? node('p','',details) : null),action);
const empty = message => node('p','empty',message);
const join = (...values) => values.filter(Boolean).join(' · ');
const linkedJob = id => state.data?.jobs.find(job => job.id === id)?.title;
function amountText(cents, sign='') {
  if (!state.hideAmounts) return `${sign}${brl(cents)}`;
  const fallback=node('span','amount-hidden','••••');
  fallback.setAttribute('aria-hidden','true');
  return node('span','',fallback,node('span','sr-only','Valor oculto'));
}
function textRecord(title, detail, action, extra) {
  return node('li','record',node('div','',node('strong','',title), detail ? node('small','',detail) : null),action || extra ? node('div','record-end',extra,action) : null);
}
const selectedLabel = () => state.day?dayLabel(state.day):monthLabel(state.month);
function stats(values, showPending=false) {
  const period=state.day?'dia':'mês';
  const cards = [
    ['Entradas na conta',values.received,`Realizadas no ${period}`,'gain'],
    ['Saídas da conta',values.spent,`Realizadas no ${period}`,''],
    [`Saldo do ${period}`,values.balance,'Entradas menos saídas',values.balance < 0 ? 'loss' : 'gain'],
  ];
  if (showPending) cards.push(['A receber',values.pending,`Receitas pendentes do ${period}`,'']);
  return node('dl',showPending?'stats':'stats stats-bank', ...cards.map(([label,value,hint,tone])=>node('div','panel stat',node('dt','',label),node('dd',state.hideAmounts?'':tone,amountText(value)),node('small','',hint))));
}
function editButton(type, item) {
  const label=type==='finance'&&(item.job_receivable||item.contract_id)&&item.state==='pending'?'Confirmar recebimento':'Editar';
  const btn = button(label,()=>openEditor(type,item));
  btn.setAttribute('aria-label',`${label}: ${item.title}`);
  return btn;
}
function eventRow(event, allowEdit = true) {
  const time = [shortTime(event.starts_at),shortTime(event.ends_at)].filter(Boolean).join('–');
  return textRecord(event.title,join(shortDay(event.event_on),time,eventTypes[event.event_type],event.place,linkedJob(event.job_id),eventStates[event.state]),allowEdit ? editButton('calendar',event) : null);
}
function overview(data) {
  const jobs = data.jobs.filter(j=>j.stage !== 'delivered' && j.stage !== 'canceled');
  const ordered = [...jobs].sort((a,b)=>(a.due_on ?? '9999').localeCompare(b.due_on ?? '9999') || b.created_at.localeCompare(a.created_at));
  const current = today();
  const inPast = state.month < current.slice(0,7);
  const events = data.calendar.filter(e=>e.state!=='canceled' && (state.day?e.event_on===state.day:e.event_on.startsWith(state.month)&&(inPast||e.event_on>=current)));
  const dates = [...events].sort((a,b)=>join(a.event_on,a.starts_at).localeCompare(join(b.event_on,b.starts_at)));
  const workPanel = node('section','panel pad',header('Trabalhos em andamento',`${jobs.length} no fluxo de produção`,button('Ver quadro',()=>showView('jobs'))),
    ordered.length ? node('ul','record-list',...ordered.slice(0,5).map(j=>textRecord(j.title,join(j.client,jobsStages[j.stage],j.due_on && `Prazo: ${shortDay(j.due_on)}`),editButton('jobs',j)))) : empty('Nenhum trabalho em andamento.'));
  const eventPanel = node('section','panel pad',header(state.day?'Eventos do dia':inPast?'Eventos do mês':'Próximos eventos',selectedLabel(),button('Ver agenda',()=>showView('calendar'))),
    dates.length ? node('ul','record-list',...dates.slice(0,5).map(e=>eventRow(e,false))) : empty('Nenhum evento cadastrado nesse período.'));
  return node('div','', stats(summarize(data.finance,state.month,state.day)),node('div','split',workPanel,eventPanel));
}
function jobsView(jobs) {
  const billing=billingStatuses(state.data.finance);
  const card = j => node('article','job-card',node('strong','',j.title), j.client ? node('small','',j.client) : null,
    j.due_on ? node('small','',`Prazo: ${shortDay(j.due_on)}`) : null,
    j.billing_kind==='freelance'?node('small','job-billing','Freela · ',amountText(j.agreed_cents),billing.has(j.id)?` · ${billing.get(j.id)}`:null):null,
    j.delivered_on?node('small','',`Entregue em ${shortDay(j.delivered_on)}`):null,editButton('jobs',j));
  const lanes = stages.map(stage=>{
    const items=jobs.filter(j=>j.stage===stage);
    return node('section',items.length?'lane':'lane lane-empty',node('h3','',jobsStages[stage],node('span','badge',String(items.length))),items.length ? node('div','',...items.map(card)) : empty('Sem trabalhos.'));
  });
  const canceled=jobs.filter(j=>j.stage==='canceled');
  return node('div','jobs-view',header('Quadro de produção','Tarefas de contrato mensal são só para organização. Ao entregar um freela, o valor entra em A receber.',button('+ Novo trabalho',()=>openEditor('jobs'),'primary')),
    node('div','board',...lanes),canceled.length ? node('details','archive',node('summary','',`Cancelados (${canceled.length})`),...canceled.map(card)) : null);
}
const shortMonth = new Intl.DateTimeFormat('pt-BR',{month:'short',timeZone:'UTC'});
function svgElement(tag, attributes) {
  const el = document.createElementNS('http://www.w3.org/2000/svg',tag);
  for (const [key,value] of Object.entries(attributes)) el.setAttribute(key,String(value));
  return el;
}
function towerPanel(title, details, groups, series, blank) {
  const panel=node('section','panel pad tower-panel',header(title,details));
  if (state.hideAmounts) {panel.append(empty('Gráfico oculto. Use Mostrar valores para visualizar.'));return panel;}
  const max=Math.max(0,...groups.flatMap(group=>group.values));
  if (!max) {panel.append(empty(blank));return panel;}
  const width=600, baseline=120, plotHeight=100, step=width/groups.length;
  const svg=svgElement('svg',{class:'tower-plot',viewBox:`0 0 ${width} ${baseline+1}`,preserveAspectRatio:'none','aria-hidden':'true',focusable:'false'});
  for (let y=baseline-plotHeight; y<=baseline; y+=25) svg.append(svgElement('line',{class:'tower-gridline',x1:0,x2:width,y1:y,y2:y}));
  const barWidth=Math.min(step*.27,50), gap=Math.min(step*.07,10);
  groups.forEach((group,i)=>group.values.forEach((value,j)=>{
    if (value<=0) return;
    const h=value/max*plotHeight;
    const x=(i+.5)*step+(j-(series.length-1)/2)*(barWidth+gap)-barWidth/2;
    svg.append(svgElement('rect',{class:`tower-bar ${series[j].tone}`,x,y:baseline-h,width:barWidth,height:h,rx:2}));
  }));
  const labels=node('div','tower-labels',...groups.map(group=>{
    const label=node('span','',group.label);label.title=group.full;return label;
  }));
  labels.setAttribute('aria-hidden','true');
  const legend=node('div','tower-legend',...series.map(item=>node('span','',node('i',`tower-swatch ${item.tone}`),item.label)));
  const columns=['Período ou categoria',...series.map(item=>item.label)].map(label=>{
    const th=node('th','',label);th.scope='col';return th;
  });
  const table=node('table','tower-table',node('thead','',node('tr','',...columns)),node('tbody','',...groups.map(group=>{
    const th=node('th','',group.full);th.scope='row';
    return node('tr','',th,...group.values.map(value=>node('td','',brl(value))));
  })));
  panel.append(svg,labels,legend,node('details','tower-values',node('summary','','Ver valores'),table));
  return panel;
}
function monthlyPanel(rows, contracts) {
  const statuses=monthlyStatus(contracts,rows,state.month);
  const open=statuses.reduce((sum,{charge})=>sum+(charge?.state==='pending'?charge.amount_cents:0),0);
  const items=statuses.map(({contract,charge,payment,status})=>{
    const actions=node('div','monthly-actions',charge?.state==='pending'?editButton('finance',charge):null,editButton('monthly',contract));
    const detail=join(status,payment&&`em ${dayLabel(payment.entry_on)}`,!charge&&`Início: ${monthLabel(contract.starts_on.slice(0,7))}`);
    return textRecord(charge?.title??contract.title,detail,actions,node('span','value',amountText(charge?.amount_cents??contract.amount_cents)));
  });
  return node('section','panel pad finance-monthly',header('Contratos mensais',`Competência: ${monthLabel(state.month)}`,button('+ Contrato mensal',()=>openEditor('monthly'),'primary')),
    items.length?node('p','monthly-total','Em aberto nesta competência: ',node('strong','',amountText(open))):null,
    items.length?node('ul','record-list',...items):empty('Cadastre os contratos recorrentes aqui. As tarefas mensais em Trabalhos continuam sem cobrança.'));
}
function cardFinanceView() {
  const bill=cardBillView(state.data.card,state.month);
  const list=(items)=>node('ul','record-list',...items.map(item=>textRecord(item.title,
    join(`Compra em ${shortDay(item.purchased_on)}`,item.category,item.parts_total>1?`Parcela ${item.part_no}/${item.parts_total}`:null,item.amount_cents<0?'Crédito da fatura':null),null,
    node('span','value',amountText(Math.abs(item.amount_cents),item.amount_cents<0?'−':'')))));
  const actions=node('div','card-controls',button('+ Compra parcelada',()=>openEditor('card'),'primary'),button('Importar fatura C6',()=>openEditor('cardImport')));
  return node('div','finance-sections',node('section','panel pad',header('Cartão de crédito',join(`Fatura de ${monthLabel(state.month)}`,'Compras e parcelas não entram no saldo da conta'),actions),
    state.day?node('p','period-note','O cartão é exibido pelo mês da fatura, mesmo com um dia selecionado.'):null),
    node('section','panel pad',header('Fatura importada','Compras, parcelas cobradas e créditos do arquivo. O pagamento aparece só na conta corrente.'),
      bill.actual.length?node('p','monthly-total','Total líquido importado: ',node('strong','',amountText(bill.actualTotal))):null,
      bill.actual.length?list(bill.actual):empty('Nenhuma fatura importada para este mês.')),
    node('section','panel pad',header('Compras lançadas manualmente','Previsão separada da fatura importada. Não some os dois totais: podem incluir a mesma compra.'),
      bill.planned.length?node('p','monthly-total','Parcelas previstas: ',node('strong','',amountText(bill.plannedTotal))):null,
      bill.planned.length?list(bill.planned):empty('Nenhuma parcela manual para este mês.')));
}
function financeView(rows) {
  const nav=node('div','finance-tabs');nav.setAttribute('role','group');nav.setAttribute('aria-label','Visões do Financeiro');
  for(const [key,label] of [['bank','Conta corrente'],['card','Cartão de crédito']]) {
    const btn=button(label,()=>{state.financeTab=key;render();$(`finance-${key}`)?.focus();});
    btn.id=`finance-${key}`;btn.setAttribute('aria-pressed',String(state.financeTab===key));nav.append(btn);
  }
  if(state.financeTab==='card')return node('div','',nav,cardFinanceView());
  const current=today();
  const {settled,receivable,payable,canceled}=financeLists(rows,state.month,state.day,current);
  const values={...summarize(rows,state.month,state.day),pending:receivable.reduce((sum,entry)=>sum+entry.amount_cents,0)};
  const paidContracts=new Map(rows.filter(r=>r.monthly_paid_entry_id).map(r=>[r.monthly_paid_entry_id,r]));
  const record = entry=>{
    const paid=entry.state==='settled', income=entry.direction==='income';
    const originalMonth=entry.entry_on.slice(0,7);
    const carried=entry.state==='pending'&&income&&originalMonth<state.month;
    const date=entry.month_only?'Sem vencimento informado':entry.job_receivable&&!paid?`Entrega: ${shortDay(entry.entry_on)}`:shortDay(entry.entry_on);
    const monthly=entry.contract_id?entry:paidContracts.get(entry.id);
    const status=entry.job_receivable||monthly?(paid?'Recebido':'Pagamento não confirmado'):financeStates[entry.state];
    const origin=carried?(entry.contract_id?'De mês anterior':`De ${monthLabel(originalMonth)}`):null;
    return textRecord(entry.title,join(date,paid&&(income?'Entrada':'Saída'),status,origin,paid&&bankMethod(entry)!=='other'?bankMethods[bankMethod(entry)]:null,entry.category,monthly&&`Mensal de ${monthLabel(monthly.contract_month.slice(0,7))}`,entry.is_freelance&&'Freela identificado',!entry.job_receivable&&linkedJob(entry.job_id)),
      editButton('finance',entry),node('span',paid&&!state.hideAmounts?`value ${income?'in':'out'}`:'value',amountText(entry.amount_cents,paid?(income?'+':'−'):'')));
  };
  const list=(items,message)=>items.length?node('ul','record-list',...items.map(record)):empty(message);
  const {flow,expenses}=financeChartData(rows,state.month,state.day);
  const flowGroups=flow.map(row=>({label:row.day?shortDay(row.day):shortMonth.format(new Date(`${row.month}-01T12:00:00Z`)),full:row.day?dayLabel(row.day):monthLabel(row.month),values:[row.received,row.spent]}));
  const categories=expenses.map(row=>({label:row.category,full:row.category,values:[row.amount]}));
  const charts=node('div','finance-towers',
    towerPanel('Entradas × saídas',state.day?'Valores realizados no dia selecionado.':'Valores realizados nos seis meses até o mês selecionado.',flowGroups,[{label:'Entradas recebidas',tone:'in'},{label:'Saídas pagas',tone:'out'}],'Sem entradas ou saídas realizadas nesse período.'),
    towerPanel('Saídas por categoria',`Somente saídas pagas · ${selectedLabel()}`,categories,[{label:'Saídas pagas',tone:'out'}],'Sem saídas pagas nesse período.'));
  const paidFreelance=settled.filter(r=>r.is_freelance&&r.direction==='income').reduce((sum,r)=>sum+r.amount_cents,0);
  const freelanceDetail=state.hideAmounts?'Freelas recebidos identificados: valor oculto':`Freelas recebidos identificados: ${brl(paidFreelance)} (já incluídos nas entradas)`;
  const grouped=Object.entries(bankMethods).map(([method,title])=>{
    const moves=settled.filter(row=>bankMethod(row)===method);
    const ins=moves.reduce((n,row)=>n+(row.direction==='income'?row.amount_cents:0),0);
    const outs=moves.reduce((n,row)=>n+(row.direction==='expense'?row.amount_cents:0),0);
    return node('details','bank-method',node('summary','',node('strong','',title),node('span','badge',String(moves.length)),
      moves.length?node('small','bank-method-totals','Entradas: ',amountText(ins),' · Saídas: ',amountText(outs)):null),list(moves,'Sem movimentações neste grupo.'));
  });
  const receivableNote=state.day?'Pendências sem data e de meses anteriores aparecem na visão mensal.':state.month<=current.slice(0,7)?'Valores que ficaram pendentes aparecem no mês atual até o recebimento ser confirmado.':null;
  return node('div','',nav,stats(values,true),charts,node('div','finance-sections',
    monthlyPanel(rows,state.data.monthly),
    node('section','panel pad finance-receivable',header('A receber',join(selectedLabel(),'Aguardando confirmação de recebimento')),
      receivableNote?node('p','period-note',receivableNote):null,list(receivable,'Nada a receber nesse período.')),
    payable.length?node('section','panel pad finance-payable',header('A pagar',selectedLabel()),list(payable)):null,
    node('section','panel pad finance-movements',header('Movimentações da conta',join(selectedLabel(),'Somente valores realizados',freelanceDetail),button('+ Lançamento',()=>openEditor('finance'),'primary')),
      ...grouped),
    canceled.length?node('details','panel pad archive',node('summary','',`Cancelados (${canceled.length})`),list(canceled)):null));
}
function agendaMonthHeader() {
  const title=node('h2','',monthLabel(state.month));
  title.id='agenda-month-title';title.tabIndex=-1;
  const control=(id,text,label,month)=>{
    const btn=button(text,()=>{
      if (!month) return;
      applyPeriod(month,null);
      const renewed=$(id);
      (renewed&&!renewed.disabled?renewed:$('agenda-month-title'))?.focus({preventScroll:true});
    },id==='agenda-current'?'ghost':'ghost period-arrow');
    btn.id=id;btn.disabled=!month;
    btn.setAttribute('aria-label',label);btn.setAttribute('aria-describedby',title.id);
    if (month) btn.title=monthLabel(month);
    return btn;
  };
  const current=today().slice(0,7);
  const controls=node('div','agenda-month-nav',
    control('agenda-previous','‹','Mês anterior',shiftMonth(state.month,-1)),
    control('agenda-current','Mês atual','Mês atual',current),
    control('agenda-next','›','Próximo mês',shiftMonth(state.month,1)));
  controls.setAttribute('role','group');controls.setAttribute('aria-label','Navegar entre os meses da agenda');
  return node('div','agenda-month-head',node('div','',title,node('p','muted','Horário de Sergipe')),controls);
}
function calendarView(events) {
  const grouped=groupAgenda(events,state.busy,state.month);
  const calendar=node('div','calendar-grid',...weekdays.map(day=>node('div','weekday',day)));
  const grid = monthGrid(state.month);
  for (const day of grid) {
    if (!day) { const cell = node('div',''); cell.setAttribute('aria-hidden','true'); calendar.append(cell); continue; }
    const rows=grouped.get(day) ?? [];
    const dots=node('span','dots'); dots.setAttribute('aria-hidden','true');
    const own=rows.some(r=>r.kind==='event' && r.event.state!=='canceled');
    const busy=rows.some(r=>r.kind==='busy');
    if (own) dots.append(node('span','dot'));
    if (busy) dots.append(node('span','dot busy'));
    const btn=node('button','day',String(Number(day.slice(-2))),dots);
    btn.type='button';
    btn.setAttribute('aria-label',join(shortDay(day),own&&'Evento na central',busy&&'Compromisso no iCloud'));
    btn.setAttribute('aria-pressed',String(day===state.day));
    if (day===today()) btn.setAttribute('aria-current','date');
    btn.addEventListener('click',()=>{
      applyPeriod(state.month,state.day===day?null:day);
      [...content.querySelectorAll('.day')].find(el=>el.getAttribute('aria-label')===btn.getAttribute('aria-label'))?.focus();
    });
    calendar.append(btn);
  }
  const days=state.day ? [[state.day,grouped.get(state.day)??[]]] : [...grouped];
  const listing=days.filter(([,items])=>items.length).map(([date,items])=>{
    const records=items.map(item=>item.kind==='busy'
      ? textRecord(item.title || 'Ocupado',item.allDay?'Dia inteiro':`${item.start}–${item.end}`,null,node('span','badge busy','iCloud')) : eventRow(item.event));
    return node('div','day-row',node('h3','',shortDay(date)),node('ul','record-list',...records));
  });
  const legend=node('div','legend',node('span','',node('i','dot'),'Evento cadastrado'),node('span','',node('i','dot busy'),'Compromisso no iCloud'));
  const sync=state.busyError?'Agenda do iCloud indisponível no momento.':state.busyNamed?`iCloud sincronizado em ${shortDay(state.checked)}.`:'Só horários do iCloud: nomes indisponíveis no momento.';
  return node('div','',header('Calendário','Os eventos da central não alteram seu iCloud.',button('+ Novo evento',()=>openEditor('calendar'),'primary')),
    node('div','agenda-layout', node('section','panel pad',agendaMonthHeader(),calendar,legend,node('p','sync',sync)),
    node('section','panel pad',header(state.day ? shortDay(state.day) : 'Compromissos do mês','Eventos privados e faixas ocupadas',state.day ? button('Ver mês',()=>{applyPeriod(state.month,null);$('agenda-month-title')?.focus({preventScroll:true});}) : null),
      ...(listing.length?listing:[empty(state.day?'Nenhum compromisso nesse dia.':'Nenhum compromisso neste mês.')]))));
}
let deliverySnapshot = '';
function syncDeliveryReminders() {
  if (!deliveryReminders || !deliveryStatus) return;
  const jobs=state.active&&state.data ? deliveriesDueToday(state.data.jobs) : [];
  const snapshot=jobs.length ? JSON.stringify(jobs) : '';
  if (snapshot===deliverySnapshot) return;
  const previous=deliverySnapshot;
  deliverySnapshot=snapshot;
  deliveryReminders.hidden=!jobs.length;
  if (!jobs.length) {
    deliveryReminders.replaceChildren();
    deliveryStatus.textContent=previous&&state.active&&state.data?'Nenhuma entrega pendente para hoje.':'';
    return;
  }
  const count=jobs.length;
  const title=count===1?'1 entrega vence hoje':`${count} entregas vencem hoje`;
  const head=header(title,`Prazo de entrega · ${dayLabel(jobs[0].due_on)}`);
  head.querySelector('h2').id='delivery-title';
  deliveryReminders.replaceChildren(head,node('ul','record-list',...jobs.map(job=>
    textRecord(job.title,join(job.client,jobsStages[job.stage]),editButton('jobs',job)))));
  deliveryStatus.textContent=`${title}.`;
}
function render() {
  syncDeliveryReminders();
  periodPicker.sync(state.view!=='jobs');
  $('page-title').replaceChildren(titles[state.view],node('span','','.'));
  for (const tab of tabs) {
    if (tab.dataset.view===state.view) tab.setAttribute('aria-current','page');
    else tab.removeAttribute('aria-current');
  }
  if (!state.data) {content.replaceChildren();return;}
  const d=state.data;
  const view={overview:()=>overview(d),jobs:()=>jobsView(d.jobs),finance:()=>financeView(d.finance),calendar:()=>calendarView(d.calendar)};
  content.replaceChildren(view[state.view]());
}
function showView(name) {
  if (!Object.hasOwn(titles,name)) return;
  state.view=name;
  render();
}
tabs.forEach(button=>button.addEventListener('click',()=>showView(button.dataset.view)));
function applyPeriod(month, day) {
  state.month=month;state.day=day;render();
}
const periodPicker=bindPeriodPicker(()=>state,applyPeriod);

function field(id,label,{value='',options,type='text',required=false,maxLength,wide=false,placeholder}={}) {
  let input;
  if (options) {
    input=node('select','',...options.map(([v,text])=>new Option(text,v)));
  } else if (type==='textarea') {
    input=node('textarea','');input.rows=3;
  } else {
    input=node('input','');input.type=type==='money'?'text':type;
    if (type==='money') {input.inputMode='decimal';input.placeholder=placeholder??'0,00';}
    if (type==='date') {input.min='2000-01-01';input.max='2099-12-31';}
    if (type==='month') {input.min='2000-01';input.max='2099-12';input.placeholder='AAAA-MM';}
  }
  input.id=`edit-${id}`;
  input.name=id;
  input.value=value??'';
  input.required=required;
  if (maxLength) input.maxLength=maxLength;
  return node('label',wide?'wide':'',label,input);
}
function openEditor(type,row=null) {
  if (!state.active || !state.data || state.saving) return;
  const r=row??{};
  const keepPrivate=type==='finance'&&state.hideAmounts&&Boolean(row);
  const contractStartLocked=type==='monthly'&&row&&state.data.finance.some(entry=>entry.contract_id===r.id);
  const matched=type==='finance'&&r.contract_id&&r.state==='pending'?existingMonthlyPayments(state.data.finance,r.amount_cents):[];
  state.edit={type,id:r.id??null,batchId:type==='card'||type==='cardImport'?crypto.randomUUID():null,entryMonth:r.entry_on?.slice(0,7),keepPrivate,contractStartLocked:contractStartLocked?r.starts_on.slice(0,7):null,
    hiddenAgreed:state.hideAmounts?(type==='monthly'?r.amount_cents:r.agreed_cents):null,managed:r.job_receivable===true||Boolean(r.contract_id),
    monthlyCharge:type==='finance'&&Boolean(r.contract_id),originalState:r.state};
  const dateDefault=state.day??(today().startsWith(state.month)?today():`${state.month}-01`);
  const jobOptions=[['','Sem vínculo'],...state.data.jobs.map(j=>[j.id,j.title])];
  const inputs=[field('title',type==='monthly'?'Cliente ou nome do contrato':'Título',{value:r.title,required:true,maxLength:120,wide:true})];
  if (type==='card') inputs.push(field('amount','Valor total da compra (R$)',{type:'money',required:true,maxLength:10}),
    field('parts','Número de parcelas (1 a 48)',{type:'number',required:true,value:2}),
    field('purchased_on','Data da compra',{type:'date',required:true,value:today()}),
    field('bill_month','Mês da primeira fatura',{type:'month',required:true,value:[state.month,today().slice(0,7)].sort()[1]}),
    field('category','Categoria (opcional)',{maxLength:120,wide:true}),node('p','wide muted','Cada parcela aparece no mês da respectiva fatura como previsão. A compra não altera a conta corrente.'));
  if (type==='cardImport') {
    const file=field('bill_file','Arquivo CSV do C6',{type:'file',required:true,wide:true});
    file.querySelector('input').accept='.csv,text/csv';
    const preview=node('p','wide muted');preview.id='bill-preview';preview.setAttribute('role','status');
    inputs.splice(0,1,file,field('bill_month','Mês de vencimento da fatura',{type:'month',required:true,value:state.month}),
      node('p','wide muted','Selecione um CSV de detalhamento do C6. Créditos e estornos ficam na fatura; lançamentos de pagamento são ignorados.'),preview);
  }
  if (type==='monthly') inputs.push(
    field('monthly_amount','Valor mensal (R$)',{type:'money',value:!state.hideAmounts&&r.amount_cents?(r.amount_cents/100).toFixed(2).replace('.',','):'',
      placeholder:state.edit.hiddenAgreed?'Oculto; em branco, mantém o valor':undefined,required:!state.edit.hiddenAgreed,maxLength:10,wide:true}),
    field('starts_on','Primeiro mês da cobrança',{type:'month',value:r.starts_on?.slice(0,7)??nextMonth(),required:true}),
    field('ends_on','Último mês (opcional)',{type:'month',value:r.ends_on?.slice(0,7)}),
    node('p','wide muted',row?'Mudanças valem para competências ainda não lançadas. Encerrar não altera cobranças já geradas.':'Cada mensalidade começa em aberto. Confira o primeiro mês antes de salvar.'));
  if (type==='jobs') inputs.push(field('client','Cliente',{value:r.client,maxLength:120}),
    field('stage','Etapa',{value:r.stage??'proposal',options:Object.entries(jobsStages),required:true}),field('due_on','Prazo previsto',{type:'date',value:r.due_on}),
    field('billing_kind','Tipo de trabalho',{value:r.billing_kind??'task',options:[['task','Tarefa / contrato mensal (sem valor)'],['freelance','Freela (com valor)']],required:true,wide:true}),
    field('agreed','Valor combinado (R$)',{type:'money',value:!state.hideAmounts&&r.agreed_cents?(r.agreed_cents/100).toFixed(2).replace('.',','):'',
      placeholder:state.edit.hiddenAgreed?'Oculto; em branco, mantém o valor':undefined,maxLength:10}),
    field('delivered_on','Data da entrega do freela',{type:'date',value:r.delivered_on}));
  if (type==='finance'&&state.edit.managed) {
    inputs.length=0;
    const pending=r.state==='pending';
    const check=node('input','');check.type='checkbox';check.id='edit-confirm_payment';check.name='confirm_payment';
    const help=state.edit.monthlyCharge?`Mensalidade de ${monthLabel(r.contract_month.slice(0,7))}. ${pending?'Só confirme após receber.':'Recebimento confirmado.'}`:
      pending?'A receber. Se o Pix já estiver lançado, vincule a entrada existente pelo campo Trabalho relacionado.':'Recebimento confirmado no Financeiro.';
    inputs.push(node('p','wide',node('strong','',r.title),' · ',amountText(r.amount_cents)),node('p','wide muted',help),
      pending?node('label','wide receipt-check',check,node('span','','Confirmo que o pagamento caiu na minha conta.')):null,
      matched.length?field('payment_source','Este recebimento já está em Movimentações?',{options:[['','Escolha uma opção'],['new','Não, registrar um novo recebimento'],
        ...matched.map(entry=>[entry.id,`Vincular: ${dayLabel(entry.entry_on)} · ${entry.title}`])],wide:true}):null,
      field('entry_on','Data em que recebeu',{type:'date',value:pending?'':r.entry_on}));
  } else if (type==='finance') inputs.push(field('direction','Tipo',{value:r.direction??'income',options:[['income','Entrada'],['expense','Saída']],required:true}),
    field('state','Situação',{value:r.state??'pending',options:Object.entries(financeStates),required:true}),
    field('payment_method','Meio na conta corrente',{value:bankMethod(r),options:Object.entries(bankMethods),required:true,wide:true}),
    field('amount',keepPrivate?'Valor oculto (em branco, mantém o atual)':'Valor em reais',{type:'money',value:!keepPrivate&&r.amount_cents?(r.amount_cents/100).toFixed(2).replace('.',','):'',maxLength:10,required:!keepPrivate,placeholder:keepPrivate?'••••':undefined}),
    field('entry_on','Data prevista ou realizada (obrigatória ao receber ou pagar)',{type:'date',value:r.month_only?'':r.entry_on??dateDefault}),
    field('is_freelance','Origem da entrada',{value:r.is_freelance?'yes':'no',options:[['no','Não identificada como freela'],['yes','Freela identificado']]}),
    field('category','Categoria',{value:r.category,maxLength:80}),field('job_id','Trabalho relacionado',{value:r.job_id,options:jobOptions}));
  if (type==='calendar') inputs.push(field('event_on','Data',{type:'date',value:r.event_on??dateDefault,required:true}),
    field('event_type','Tipo de evento',{value:r.event_type??'coverage',options:Object.entries(eventTypes),required:true}),
    field('starts_at','Início',{type:'time',value:shortTime(r.starts_at)}),field('ends_at','Fim',{type:'time',value:shortTime(r.ends_at)}),
    field('state','Situação',{value:r.state??'planned',options:Object.entries(eventStates),required:true}),
    field('place','Local',{value:r.place,maxLength:120}),field('job_id','Trabalho relacionado',{value:r.job_id,options:jobOptions,wide:true}));
  if (!keepPrivate&&type!=='card'&&type!=='cardImport') inputs.push(field('notes','Observações',{type:'textarea',value:r.notes,maxLength:1500,wide:true}));
  $('editor-title').textContent=state.edit.managed&&r.state==='pending'?(state.edit.monthlyCharge?'Recebimento do contrato':'Recebimento do freela'):`${row?'Editar':'Novo'} ${specs[type].singular}`;
  saveButton.textContent='Salvar';
  $('editor-fields').replaceChildren(...inputs.filter(Boolean));feedback('editor-status');
  if (contractStartLocked) {const start=$('edit-starts_on');start.disabled=true;start.required=false;}
  if (type==='card') {
    const parts=$('edit-parts');parts.min='1';parts.max='48';parts.step='1';
    $('edit-purchased_on').max=today();
  }
  if (type==='cardImport') {
    const file=$('edit-bill_file'), month=$('edit-bill_month'), edit=state.edit;
    const update=async()=>{
      const selected=file.files?.[0], period=month.value, marker=Symbol();edit.marker=marker;
      const preview=$('bill-preview');edit.bill=null;saveButton.disabled=true;
      preview.textContent='';
      if (!selected||!period) return;
      try {
        if(selected.size>500000) throw new Error('O CSV pode ter até 500 KB.');
        const bill=parseC6Bill(await selected.text(),period);
        if(state.edit!==edit||edit.marker!==marker)return;
        edit.bill=bill;saveButton.disabled=false;
        preview.replaceChildren(`${bill.items.length} compras ou créditos · valor líquido: `,amountText(bill.total),` · ${bill.paymentsIgnored} pagamento(s) ignorado(s).`);
      } catch (e) {if(state.edit===edit&&edit.marker===marker)preview.textContent=e.message;}
    };
    file.addEventListener('change',()=>{const detected=c6BillMonth(file.files?.[0]?.name??'');if(detected)month.value=detected;void update();});
    month.addEventListener('input',update);saveButton.disabled=true;
  }
  if (type==='finance'&&!state.edit.managed) {
    const direction=$('edit-direction'), method=$('edit-payment_method');
    const sync=()=>{
      const income=direction.value==='income';
      for(const option of method.options)option.disabled=income&&['debit','bill'].includes(option.value);
      if(method.selectedOptions[0]?.disabled)method.value='other';
    };
    direction.addEventListener('change',sync);sync();
  }
  if (type==='jobs') {
    const kind=$('edit-billing_kind'), stage=$('edit-stage'), amount=$('edit-agreed'), delivered=$('edit-delivered_on');
    delivered.max=today();
    const sync=()=>{
      const freelance=kind.value==='freelance', completed=freelance&&stage.value==='delivered';
      amount.parentElement.hidden=amount.disabled=!freelance;
      amount.required=freelance&&!state.edit.hiddenAgreed;
      delivered.parentElement.hidden=delivered.disabled=!completed;
      delivered.required=completed;
      if (completed&&!delivered.value) delivered.value=today();
    };
    kind.addEventListener('change',sync);stage.addEventListener('change',sync);sync();
  }
  if (type==='finance'&&state.edit.managed) {
    const confirm=$('edit-confirm_payment'), payment=$('edit-entry_on'), source=$('edit-payment_source');
    payment.max=today();
    const sync=()=>{
      const show=!confirm||confirm.checked;
      const needsDate=show&&(!source||source.value==='new');
      if (source) {source.disabled=source.parentElement.hidden=!show;source.required=show;}
      payment.disabled=payment.parentElement.hidden=!needsDate;payment.required=needsDate;
      if (confirm) {
        saveButton.textContent=show?'Confirmar recebimento':'Salvar observações';
        saveButton.disabled=!show&&state.edit.keepPrivate;
      }
    };
    confirm?.addEventListener('change',sync);source?.addEventListener('change',sync);sync();
  }
  editor.showModal();($('edit-title')??$('edit-bill_file')??$('edit-confirm_payment')??$('edit-entry_on'))?.focus();
}
function payload(type, form) {
  const text=k=>String(form.get(k)??'').trim();
  const opt=k=>text(k)||null;
  const notes=form.has('notes')?{notes:opt('notes')}:{};
  if (type==='finance'&&state.edit?.managed) {
    const paidOn=text('entry_on');
    if (state.edit.originalState==='pending'&&!form.has('confirm_payment')) return notes;
    if (state.edit.monthlyCharge&&form.has('payment_source')) {
      const existing=text('payment_source');
      if (!existing) throw new Error('Escolha se o recebimento é novo ou já está nas Movimentações.');
      if (existing!=='new') return {...notes,existing_id:existing};
    }
    if (!validDay(paidOn)||paidOn>today()) throw new Error('Informe a data em que você recebeu. Ela não pode estar no futuro.');
    return {...notes,entry_on:paidOn};
  }
  if(type==='cardImport') {
    if(!state.edit.bill)throw new Error('Selecione uma fatura válida e confira a prévia.');
    return {p_source:'c6',p_month:`${text('bill_month')}-01`,p_items:state.edit.bill.items,p_id:state.edit.batchId};
  }
  const title=text('title');
  if (!title) throw new Error('Preencha o título.');
  const base={title,...notes};
  if (type==='card') {
    const date=text('purchased_on'), month=text('bill_month');
    if(!validDay(date)||date>today()||date.slice(0,7)>month)throw new Error('Confira a data da compra: ela não pode ser futura nem posterior ao mês da primeira fatura.');
    const parts=installmentPlan(text('amount'),text('parts'),month);
    return {p_source:'plan',p_month:`${month}-01`,p_items:parts.map(p=>[date,title,text('category'),p.amount_cents,p.part_no,p.parts_total]),p_id:state.edit.batchId};
  }
  if (type==='monthly') return {...base,...contractTerms(text('monthly_amount'),state.edit?.contractStartLocked??text('starts_on'),text('ends_on'),state.edit?.hiddenAgreed)};
  if (type==='jobs') {
    if (opt('due_on')&&!validDay(text('due_on'))) throw new Error('Informe um prazo válido.');
    const stage=text('stage');
    return {...base,client:opt('client'),stage,due_on:opt('due_on'),...jobBilling(text('billing_kind'),stage,text('agreed'),text('delivered_on'),state.edit?.hiddenAgreed)};
  }
  if (type==='finance') {
    const rawAmount=text('amount');
    const keepAmount=!rawAmount&&state.edit?.keepPrivate;
    const amount_cents=amountToCents(rawAmount);
    if (!keepAmount&&amount_cents===null) throw new Error('Informe um valor positivo com até duas casas decimais, como 350,00.');
    const direction=text('direction'), entryState=text('state'), date=text('entry_on');
    if ((!date&&entryState!=='pending')||(date&&!validDay(date))) throw new Error('Informe uma data válida. Só um lançamento pendente pode ficar sem vencimento.');
    return {...base,...(keepAmount?{}:{amount_cents}),direction,state:entryState,payment_method:text('payment_method')||'other',entry_on:date||`${state.edit?.entryMonth??state.month}-01`,month_only:!date,is_freelance:direction==='income'&&text('is_freelance')==='yes',category:opt('category'),job_id:opt('job_id')};
  }
  const starts_at=opt('starts_at'), ends_at=opt('ends_at');
  if (!validDay(text('event_on'))) throw new Error('Informe uma data válida.');
  if ((starts_at&&!validTime(starts_at))||(ends_at&&(!starts_at||!validTime(ends_at)||ends_at<=starts_at))) throw new Error('O horário de fim deve ser posterior ao início, no mesmo dia.');
  return {...base,event_on:text('event_on'),starts_at,ends_at,event_type:text('event_type'),state:text('state'),place:opt('place'),job_id:opt('job_id')};
}
$('editor-close').addEventListener('click',()=>{if(!state.saving)editor.close();});
editor.addEventListener('cancel',e=>{if(state.saving)e.preventDefault();});
editor.addEventListener('close',()=>{state.edit=null;saveButton.disabled=false;$('editor-fields').replaceChildren();feedback('editor-status');});
recordForm.addEventListener('submit',async e=>{
  e.preventDefault();
  if (!state.active||!state.edit||state.saving) return;
  const {type,id}=state.edit, ownSession=state.session;
  let values;
  try {values=payload(type,new FormData(recordForm));} catch(error){feedback('editor-status',error.message,true);return;}
  const cardBatch=type==='card'||type==='cardImport';
  const confirmPayment=type==='finance'&&state.edit.managed&&state.edit.originalState==='pending'&&Boolean(values.entry_on||values.existing_id);
  if (!Object.keys(values).length) return;
  state.saving=true;saveButton.disabled=true;$('editor-close').disabled=true;
  feedback('editor-status',confirmPayment?'Confirmando recebimento…':'Salvando…');
  try {
    let result;
    if (confirmPayment) {
      const params={p_id:id,p_paid_on:values.entry_on??null,p_notes:values.notes??null,p_update_notes:Object.hasOwn(values,'notes')};
      result=state.edit.monthlyCharge?await supabase.rpc('central_confirm_monthly_payment',{...params,p_existing_id:values.existing_id??null}):
        await supabase.rpc('central_confirm_freela_payment',params);
    } else if(cardBatch) {
      result=await supabase.rpc('central_save_card_batch',values);
    } else {
      const table=supabase.from(specs[type].table);
      const query=id?table.update(values).eq('id',id):table.insert(values);
      result=await query.select('id').single();
    }
    if (type==='monthly'&&result.error?.code==='23505') throw new Error('monthly_duplicate');
    if (result.error||!(cardBatch?Number.isInteger(result.data)&&result.data>=0:confirmPayment?result.data===id:result.data?.id)) throw new Error(result.error?.message??'Falha ao salvar');
    if (state.session!==ownSession) return;
    if(cardBatch){state.month=values.p_month.slice(0,7);state.day=null;}
    editor.close();
    await refresh(cardBatch?(result.data===0?'Registro já salvo. Nenhum item duplicado.':type==='cardImport'?'Fatura importada sem alterar a conta corrente.':'Compra registrada no cartão.'):confirmPayment?'Recebimento confirmado.':'Salvo.');
  } catch (error) {
    const messages={card_month_exists:'Já existe outra fatura C6 para esse mês. Confira o arquivo e a competência; nada foi alterado.',card_bad_batch:'Confira as parcelas e o mês da fatura.',freela_use_existing:'Esse freela já tem um lançamento. Use Confirmar recebimento na pendência ou vincule um Pix já recebido de mesmo valor.',
      freela_confirm_payment:'Use Confirmar recebimento para dar baixa neste lançamento.',freela_not_pending:'Este lançamento não está mais pendente. Atualize o painel e confira a situação.',
      freela_bad_payment_date:'Informe a data em que você recebeu. Ela não pode estar no futuro.',
      freela_update_job:'Edite valor e dados da entrega em Trabalhos. A data do recebimento fica aqui no Financeiro.',freela_future_delivery:'A data da entrega não pode estar no futuro.',
      monthly_duplicate:'Já existe um contrato com esse nome. Edite o cadastro existente.',monthly_start_locked:'O primeiro mês não pode mudar após gerar cobranças.',
      monthly_not_pending:'Esta mensalidade não está mais em aberto. Atualize o painel.',monthly_bad_link:'Este Pix não pode ser vinculado. Confira o valor e se já está vinculado.',
      monthly_use_confirm:'Use Confirmar recebimento no contrato mensal para dar baixa.',monthly_payment_linked:'Esta entrada já está vinculada a um contrato mensal.',
      monthly_bad_date:'Informe uma data de recebimento válida que não esteja no futuro.'};
    if(state.session===ownSession) feedback('editor-status',messages[error.message]??'Não foi possível salvar. Verifique a conexão e tente novamente.',true);
  } finally {
    state.saving=false;
    saveButton.disabled=($('edit-confirm_payment')?.checked===false&&state.edit?.keepPrivate===true)||(state.edit?.type==='cardImport'&&!state.edit.bill);
    $('editor-close').disabled=false;
  }
});

async function allRows({table,select}) {
  const rows=[];
  const size=200;
  for (let page=0;page<50;page++) {
    const {data,error}=await supabase.from(table).select(select).order('id',{ascending:true}).range(page*size,(page+1)*size-1);
    if(error||!Array.isArray(data)) throw new Error('Falha de leitura');
    rows.push(...data);
    if(data.length<size) return rows;
  }
  throw new Error('Limite de paginação');
}
async function loadBusy() {
  try {
    const {data,error}=await supabase.from('central_icloud_agenda').select('checked_on,updated_at,days')
      .eq('id',1).abortSignal(AbortSignal.timeout(5000)).maybeSingle();
    const snapshot=!error&&normalizePrivateAgenda(data);
    if (snapshot) return {...snapshot,error:false,named:true};
  } catch { /* Sem nomes, ainda é possível mostrar a disponibilidade pública. */ }
  try {
    const response=await fetch('../disponibilidade.json',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(5000)});
    if(!response.ok) throw new Error('Agenda indisponível');
    const json=await response.json();
    if (!json || !Object.hasOwn(json,'ocupado')) throw new Error('Formato inválido');
    return {...normalizeBusy(json),error:false,named:false};
  } catch {return {days:new Map(),checked:null,error:true,named:false};}
}
function accessState(active) {
  state.active=active;state.session++;state.request++;
  gate.hidden=active;app.hidden=!active;$('logout').hidden=!active;$('portfolio-link').hidden=active;
  deadlinePush.setActive(active);
  if (!active) {
    if(editor.open) editor.close();
    periodPicker.close();
    state.data=null;state.busy=new Map();state.checked=null;state.busyError=false;state.busyNamed=false;state.day=null;state.view='overview';state.financeTab='bank';
    content.replaceChildren();syncDeliveryReminders();
    if (deliveryStatus) deliveryStatus.textContent='';
    feedback('app-status');$('refresh').disabled=false;
  }
}
async function refresh(success='') {
  const ownRequest=++state.request;
  const active=()=>state.active&&ownRequest===state.request;
  $('refresh').disabled=true;feedback('app-status','Atualizando dados…');
  try {
    const access=await supabase.rpc('central_can_access');
    if (!active()) return;
    if(access.error) throw new Error('Falha de autorização');
    if(access.data!==true) {
      accessState(false);await supabase.auth.signOut({scope:'local'});
      feedback('auth-status','Esta conta não tem acesso à central.',true);return;
    }
    const sync=await supabase.rpc('central_sync_monthly_charges');
    if (!active()) return;
    if (sync.error||!Number.isInteger(sync.data)) throw new Error('Falha ao atualizar contratos');
    const [jobs,finance,monthly,calendar,card,busy]=await Promise.all([allRows(specs.jobs),allRows(specs.finance),allRows(specs.monthly),allRows(specs.calendar),allRows(specs.card),loadBusy()]);
    if (!active()) return;
    jobs.sort((a,b)=>b.created_at.localeCompare(a.created_at));
    state.data={jobs,finance,monthly,calendar,card};state.busy=busy.days;state.checked=busy.checked;state.busyError=busy.error;state.busyNamed=busy.named;
    render();feedback('app-status',success);
  } catch {
    if (!active()) return;
    state.data=null;state.busy=new Map();
    if (editor.open) editor.close();
    render();feedback('app-status','Os dados não puderam ser carregados. Use Atualizar para tentar novamente.',true);
  } finally {if (active()) $('refresh').disabled=false;}
}
$('refresh').addEventListener('click',()=>refresh());
if (deliveryReminders) {
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) syncDeliveryReminders();});
  setInterval(()=>{if (!document.hidden&&state.active&&state.data) syncDeliveryReminders();},60000);
}
$('logout').addEventListener('click',async()=>{
  accessState(false);$('login-fields').disabled=true;feedback('auth-status','Encerrando a sessão…');
  try {await supabase.auth.signOut({scope:'local'});} finally {location.reload();}
});

async function connect() {
  const config=window.CONEMAKER_CENTRAL;
  if (typeof config?.supabaseUrl!=='string'||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.supabaseUrl)||typeof window.supabase?.createClient!=='function') return null;
  try {
    const response=await fetch(`${config.supabaseUrl}/functions/v1/central-config`,{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
    if (!response.ok) return null;
    const {publishableKey}=await response.json();
    if (typeof publishableKey!=='string'||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) return null;
    return window.supabase.createClient(config.supabaseUrl,publishableKey,{auth:{persistSession:false,detectSessionInUrl:false,autoRefreshToken:true}});
  } catch {return null;}
}
feedback('auth-status','Conectando à Central…');
supabase=await connect();
if (supabase) {
  feedback('auth-status');
  supabase.auth.onAuthStateChange((event)=>{
    if(event==='SIGNED_OUT'&&state.active){accessState(false);feedback('auth-status','Sessão encerrada. Entre novamente.');}
  });
  loginForm.addEventListener('submit',async e=>{
    e.preventDefault();
    if ($('login-fields').disabled) return;
    const email=$('email').value.trim(), password=$('password').value;
    $('password').value='';$('login-fields').disabled=true;
    feedback('auth-status','Validando acesso…');
    try {
      const login=await supabase.auth.signInWithPassword({email,password});
      if (login.error||!login.data?.session) {feedback('auth-status','Não foi possível entrar. Confira o e-mail e a senha e tente novamente.',true);return;}
      const access=await supabase.rpc('central_can_access');
      if(access.error||access.data!==true) {
        await supabase.auth.signOut({scope:'local'});
        feedback('auth-status','Esta conta não tem acesso à central, ou a autorização está indisponível.',true);return;
      }
      $('email').value='';feedback('auth-status');
      accessState(true);showView('overview');await refresh();
    } catch {
      await supabase.auth.signOut({scope:'local'}).catch(()=>{});
      feedback('auth-status','Não foi possível validar seu acesso. Tente novamente.',true);
    } finally {$('login-fields').disabled=false;}
  });
  $('login-fields').disabled=false;
} else {
  feedback('auth-status','Não foi possível conectar à Central. Recarregue para tentar novamente. Nenhum dado privado é exibido.',true);
}
