const scope=new URL('./',import.meta.url);
const worker=new URL('deadline-sw.js',scope);
const asBytes=key=>Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
const isIOS=()=>/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;

export function bindDeadlinePush(call) {
  const panel=document.getElementById('push-settings');
  if(!panel) return {setActive(){}};
  const toggle=document.getElementById('push-toggle'), test=document.getElementById('push-test'), status=document.getElementById('push-status');
  let enabled=false, generation=0, busy=false, registration, subscription, key, registered=false;
  const supports=()=>isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
  const permitted=()=>enabled&&supports()&&(!isIOS()||standalone())&&Notification.permission!=='denied';
  function draw(message) {
    if(message!==undefined) status.textContent=message;
    toggle.hidden=!permitted();
    toggle.disabled=busy;
    toggle.textContent=registered?'Desativar neste dispositivo':key?'Ativar neste dispositivo':'Conectar notificações';
    test.hidden=!registered||!permitted();test.disabled=busy;
  }
  async function request(action,extra={}) {
    const result=await call({action,...extra});
    if(!result?.data||result.error) throw new Error('Notificação indisponível');
    return result.data;
  }
  async function prepare() {
    if(!enabled||busy) return;
    if(isIOS()&&!standalone()) {draw('No iPhone, abra no Safari, use Compartilhar → Adicionar à Tela de Início e abra pelo ícone.');return;}
    if(!supports()) {draw('Neste dispositivo, abra a Central em um navegador compatível, como uma versão recente do Safari.');return;}
    if(Notification.permission==='denied') {draw('As notificações estão bloqueadas. Permita nas configurações do navegador ou do dispositivo e volte à Central.');return;}
    const own=generation;
    busy=true;draw('Verificando notificações neste dispositivo…');
    try {
      const install=await navigator.serviceWorker.register(worker.href,{scope:scope.pathname});
      const active=install.active?install:await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(reject,7000))]);
      if(own!==generation||active.scope!==scope.href) return;
      registration=active;
      const local=await active.pushManager.getSubscription();
      const on=Boolean(local&&(await request('status',{endpoint:local.endpoint})).active);
      if(own!==generation) return;
      subscription=local;registered=on;
      if(!on){
        if(local){await local.unsubscribe();if(own!==generation)return;subscription=null;}
        const result=await request('key');
        if(own!==generation) return;
        if(!/^[A-Za-z0-9_-]{87}$/.test(result.publicKey??'')) throw new Error('Sem configuração');
        key=asBytes(result.publicKey);
      }
      draw(registered?'Ativas neste dispositivo para as 09:00 (Sergipe).':'Pronto para ativar neste dispositivo.');
    } catch {if(own===generation) draw('Não foi possível conectar as notificações. Tente conectar novamente.');}
    finally {if(own===generation){busy=false;draw();}}
  }
  panel.addEventListener('toggle',()=>{if(panel.open) void prepare();});
  toggle.addEventListener('click',async()=>{
    if(!permitted()||busy) return;
    if(!registered&&(!key||!registration)){await prepare();return;}
    const own=generation;
    busy=true;draw();
    try {
      if(registered&&subscription){
        await request('disable',{endpoint:subscription.endpoint});
        if(own!==generation)return;
        registered=false;key=null;
        await subscription.unsubscribe().catch(()=>false);
        if(own!==generation)return;
        subscription=null;draw('Notificações desativadas neste dispositivo.');
      } else {
        // O pedido de permissão do Safari começa diretamente no clique.
        const local=subscription??await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
        if(own!==generation){if(!subscription) await local.unsubscribe().catch(()=>false);return;}
        subscription=local;
        const {endpoint,keys}=local.toJSON();
        await request('save',{endpoint,keys});
        if(own!==generation)return;
        registered=true;draw('Notificações ativadas neste dispositivo às 09:00 (Sergipe). Você já pode enviar um teste.');
      }
    } catch {if(own===generation)draw(Notification.permission==='denied'?'Notificações bloqueadas neste dispositivo. Veja as configurações de permissão.':'Não foi possível concluir. Tente novamente.');}
    finally {if(own===generation){busy=false;draw();}}
  });
  test.addEventListener('click',async()=>{
    if(!registered||!subscription||busy)return;
    const own=generation;
    busy=true;draw('Enviando notificação de teste…');
    try {
      await request('test',{endpoint:subscription.endpoint});
      if(own===generation)draw('Teste enviado. Confira a central de notificações deste dispositivo.');
    } catch {if(own===generation)draw('Não foi possível enviar o teste. Aguarde 30 segundos ou confira as permissões.');}
    finally {if(own===generation){busy=false;draw();}}
  });
  return {setActive(active){
    enabled=active;generation++;busy=false;registration=null;subscription=null;key=null;registered=false;
    panel.open=false;panel.hidden=!active;draw('Abra para verificar as permissões deste dispositivo.');
  }};
}
