export const timeZone = 'America/Maceio';
export const jobsStages = Object.freeze({ proposal: 'Orçamento', confirmed: 'Confirmado', capture: 'Captação', editing: 'Edição', delivered: 'Entregue', canceled: 'Cancelado' });
export const stages = Object.keys(jobsStages).filter(key => key !== 'canceled');
export const financeStates = Object.freeze({ pending: 'Pendente', settled: 'Realizado', canceled: 'Cancelado' });
export const eventStates = Object.freeze({ planned: 'Marcado', done: 'Realizado', canceled: 'Cancelado' });
export const eventTypes = Object.freeze({ coverage: 'Cobertura', meeting: 'Reunião', delivery: 'Entrega', other: 'Outro' });
export const maxCents = 999999999;

export function today(now = new Date()) {
  const parts = new Intl.DateTimeFormat('pt-BR', {timeZone, day:'2-digit', month:'2-digit', year:'numeric'}).formatToParts(now);
  const get = type => parts.find(part => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export function validDay(day) {
  if (typeof day !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(day)) return false;
  const actual = new Date(`${day}T12:00:00Z`);
  return Number.isFinite(+actual) && actual.toISOString().slice(0,10) === day;
}
export const validMonth = month => typeof month === 'string' && validDay(`${month}-01`);
export const validTime = (value, end = false) => typeof value === 'string' && (/^([01]\d|2[0-3]):[0-5]\d$/.test(value) || (end && value === '24:00'));
const displayDate = new Intl.DateTimeFormat('pt-BR', {timeZone:'UTC', day:'2-digit', month:'short'});
const displayFullDate = new Intl.DateTimeFormat('pt-BR', {timeZone:'UTC', day:'numeric', month:'long', year:'numeric'});
const displayMonth = new Intl.DateTimeFormat('pt-BR', {timeZone:'UTC', month:'long', year:'numeric'});
const currency = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'});
export const shortDay = day => validDay(day) ? displayDate.format(new Date(`${day}T12:00:00Z`)) : 'Sem data';
export const dayLabel = day => validDay(day) ? displayFullDate.format(new Date(`${day}T12:00:00Z`)) : 'Sem data';
export const monthLabel = month => validMonth(month) ? displayMonth.format(new Date(`${month}-01T12:00:00Z`)) : '';
export const brl = cents => currency.format(cents / 100);
export const shortTime = time => time ? String(time).slice(0,5) : '';

export function amountToCents(value) {
  const raw = String(value ?? '').trim();
  if (!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(raw)) return null;
  const [units, decimal = ''] = raw.split(/[.,]/);
  const cents = Number(units) * 100 + Number(decimal.padEnd(2, '0'));
  return cents > 0 && cents <= maxCents ? cents : null;
}
export function financeInPeriod(row, month, day = null) {
  if (day !== null && (row.entry_on !== day || row.month_only)) return false;
  return validDay(row.entry_on) && row.entry_on.startsWith(month+'-') && Number.isSafeInteger(row.amount_cents) && row.amount_cents >= 1 && row.amount_cents <= maxCents;
}
export function summarize(rows, month, day = null) {
  const stats = {received:0, spent:0, pending:0, balance:0};
  for (const row of rows) {
    if (!financeInPeriod(row, month, day)) continue;
    if (row.state === 'settled' && row.direction === 'income') stats.received += row.amount_cents;
    if (row.state === 'settled' && row.direction === 'expense') stats.spent += row.amount_cents;
    if (row.state === 'pending' && row.direction === 'income') stats.pending += row.amount_cents;
  }
  stats.balance = stats.received - stats.spent;
  return stats;
}
export function financeChartData(rows, month, day = null) {
  if (!validMonth(month) || (day !== null && (!validDay(day) || day.slice(0,7)!==month))) return {flow:[], expenses:[]};
  const [year, number] = month.split('-').map(Number);
  const flow = day ? [{day, ...summarize(rows,month,day)}] : Array.from({length:6}, (_, i) => {
    const key = new Date(Date.UTC(year, number-6+i, 1)).toISOString().slice(0,7);
    return validMonth(key) ? {month:key, ...summarize(rows,key)} : null;
  }).filter(Boolean);
  const totals = new Map();
  for (const row of rows) {
    if (!financeInPeriod(row,month,day) || row.direction!=='expense' || row.state!=='settled') continue;
    const category = row.category?.trim() || 'Sem categoria';
    const key = category.toLocaleLowerCase('pt-BR');
    const stat = totals.get(key) ?? {category, amount:0};
    stat.amount += row.amount_cents;
    totals.set(key,stat);
  }
  const expenses = [...totals.values()].sort((a,b)=>b.amount-a.amount || a.category.localeCompare(b.category,'pt-BR'));
  if (expenses.length > 6) {
    const remainder = expenses.splice(5);
    expenses.push({category:'Demais categorias', amount:remainder.reduce((sum, r)=>sum+r.amount,0)});
  }
  return {flow, expenses};
}
export function normalizeBusy(data) {
  const days = new Map();
  const source = data?.ocupado;
  if (source && typeof source === 'object' && !Array.isArray(source)) {
    for (const [d, intervals] of Object.entries(source)) {
      if (!validDay(d)) continue;
      if (intervals === 'dia') {days.set(d,[{start:'00:00',end:'24:00',allDay:true}]);continue;}
      if (!Array.isArray(intervals)) continue;
      const unique = new Map();
      for (const pair of intervals) {
        if (!Array.isArray(pair) || pair.length !== 2) continue;
        const [start, end] = pair;
        if (validTime(start) && validTime(end,true) && start < end) unique.set(`${start}-${end}`, {start,end});
      }
      if (unique.size) days.set(d,[...unique.values()].sort((a,b)=>a.start.localeCompare(b.start)));
    }
  }
  return {days, checked:validDay(data?.verificado) ? data.verificado : null};
}
export function normalizePrivateAgenda(snapshot, now=Date.now()) {
  const checked = snapshot?.checked_on;
  const age = now - Date.parse(snapshot?.updated_at);
  const source = snapshot?.days;
  if (!validDay(checked) || !Number.isFinite(age) || age < -300000 || age > 26*3600000 ||
      !source || typeof source !== 'object' || Array.isArray(source)) return null;
  const days = new Map();
  for (const [day, events] of Object.entries(source)) {
    if (!validDay(day) || !Array.isArray(events)) continue;
    const entries = [];
    for (const event of events) {
      const {inicio:start, fim:end, dia_inteiro:allDay, titulo} = event ?? {};
      if (!validTime(start) || !validTime(end,true) || start >= end) continue;
      entries.push({start,end,allDay:allDay===true,title:typeof titulo==='string'?titulo.trim().slice(0,240):''});
    }
    if (entries.length) days.set(day,entries);
  }
  return {days,checked};
}
export function monthGrid(month) {
  if (!validMonth(month)) return [];
  const first = new Date(`${month}-01T12:00:00Z`);
  const [year, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(year,m,0)).getUTCDate();
  const offset = (first.getUTCDay()+6)%7;
  const cells = [...Array(offset).fill(null), ...Array.from({length:count}, (_,i)=>`${month}-${String(i+1).padStart(2,'0')}`)];
  return [...cells,...Array((7 - cells.length % 7) % 7).fill(null)];
}
export function groupAgenda(rows, days, month) {
  const grouped = new Map();
  const add = (date, item) => {
    if (!validDay(date) || date.slice(0,7) !== month) return;
    if (!grouped.has(date)) grouped.set(date, []);
    grouped.get(date).push(item);
  };
  for (const event of rows) add(event.event_on, {kind:'event', start:shortTime(event.starts_at), event});
  for (const [date, intervals] of days) for (const interval of intervals) add(date,{kind:'busy',...interval});
  return new Map([...grouped].sort(([a],[b])=>a.localeCompare(b)).map(([d,items])=>[d,items.sort((a,b)=>a.start.localeCompare(b.start))]));
}
