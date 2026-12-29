import {dayLabel, monthGrid, monthLabel, today, validMonth} from './model.mjs?v=periodo-1';

export const weekdays = ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
const get = id => document.getElementById(`period-${id}`);
const monthName = new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'UTC'});
const months = Array.from({length:12},(_,i)=>monthName.format(new Date(Date.UTC(2026,i,1))));
const pad = value => String(value).padStart(2,'0');
const dateKey = (year,month) => `${year}-${pad(month)}`;

export function shiftMonth(month,offset) {
  if (!validMonth(month)||!Number.isSafeInteger(offset)||Math.abs(offset)>1200) return null;
  const [year,number]=month.split('-').map(Number);
  const date=new Date(Date.UTC(year,number-1+offset,1));
  const key=dateKey(date.getUTCFullYear(),date.getUTCMonth()+1);
  return validMonth(key)?key:null;
}

export function bindPeriodPicker(read, apply) {
  const trigger=get('open'), dialog=get('dialog'), grid=get('grid');
  // Páginas antigas em cache ainda podem carregar este módulo após a publicação.
  if (!trigger || !dialog) {
    const legacy=document.getElementById('report-month');
    const sync=()=>{if (legacy) legacy.value=read().month;};
    legacy?.addEventListener('change',()=>validMonth(legacy.value)?apply(legacy.value,null):sync());
    return {sync,close(){}};
  }
  const byMonth=get('by-month'), byDay=get('by-day');
  const monthSelect=get('month'), yearSelect=get('year');
  const previous=get('previous'), next=get('next');
  let browse, mode;
  monthSelect.replaceChildren(...months.map((name,i)=>new Option(name,pad(i+1))));
  yearSelect.replaceChildren(...Array.from({length:100},(_,i)=>new Option(String(2000+i))));

  function dismiss() {
    dialog.close();
    trigger.focus();
  }
  function select(value) {
    dismiss();
    apply(value.slice(0,7),value.length===10?value:null);
  }
  function cell(value, label, current, selected) {
    const button=document.createElement('button');
    button.type='button';
    button.className='day';
    button.textContent=label;
    button.setAttribute('aria-label',mode==='day'?dayLabel(value):monthLabel(value));
    button.setAttribute('aria-pressed',String(selected));
    if (current) button.setAttribute('aria-current',mode==='day'?'date':'true');
    button.addEventListener('click',()=>select(value));
    return button;
  }
  const shifted = offset => shiftMonth(browse,mode==='day'?offset:offset*12);
  function paint() {
    const now=today(), current=read();
    const byDate=mode==='day', year=browse.slice(0,4);
    byMonth.setAttribute('aria-pressed',String(!byDate));
    byDay.setAttribute('aria-pressed',String(byDate));
    monthSelect.hidden=!byDate;
    monthSelect.value=browse.slice(5);
    yearSelect.value=year;
    previous.setAttribute('aria-label',byDate?'Mês anterior':'Ano anterior');
    next.setAttribute('aria-label',byDate?'Próximo mês':'Próximo ano');
    previous.disabled=!shifted(-1);
    next.disabled=!shifted(1);
    get('help').textContent=byDate?'Selecione uma data para ver apenas aquele dia.':'Selecione um mês para ver o período completo.';
    grid.className=byDate?'calendar-grid period-days':'period-months';
    if (byDate) {
      const headings=weekdays.map(name=>{
        const el=document.createElement('span');el.className='weekday';el.textContent=name;return el;
      });
      const dates=monthGrid(browse).map(date=>{
        if (date) return cell(date,String(Number(date.slice(-2))),date===now,date===current.day);
        const blank=document.createElement('span');blank.setAttribute('aria-hidden','true');return blank;
      });
      grid.replaceChildren(...headings,...dates);
    } else {
      grid.replaceChildren(...months.map((label,i)=>{
        const month=dateKey(year,i+1);
        return cell(month,label,now.startsWith(month),!current.day&&current.month===month);
      }));
    }
  }
  function move(offset) {
    const changed=shifted(offset);
    if (changed) {browse=changed;paint();}
  }
  trigger.addEventListener('click',()=>{
    const current=read();
    browse=current.month;mode=current.day?'day':'month';
    paint();dialog.showModal();(current.day?byDay:byMonth).focus();
  });
  get('close').addEventListener('click',dismiss);
  dialog.addEventListener('cancel',event=>{event.preventDefault();dismiss();});
  byMonth.addEventListener('click',()=>{mode='month';paint();});
  byDay.addEventListener('click',()=>{mode='day';paint();});
  previous.addEventListener('click',()=>move(-1));
  next.addEventListener('click',()=>move(1));
  const change=()=>{browse=`${yearSelect.value}-${monthSelect.value}`;paint();};
  for (const input of [monthSelect,yearSelect]) input.addEventListener('change',change);
  get('this-month').addEventListener('click',()=>select(today().slice(0,7)));
  get('today').addEventListener('click',()=>select(today()));

  return {
    sync(visible) {
      const current=read();
      get('filter').hidden=!visible;
      get('value').textContent=current.day?dayLabel(current.day):monthLabel(current.month);
    },
    close() {if (dialog.open) dialog.close();},
  };
}
