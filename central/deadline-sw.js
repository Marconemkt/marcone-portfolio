self.addEventListener('push',event=>{
  let kind;
  try {kind=event.data?.json().kind;} catch {return;}
  if(kind!=='test'&&kind!=='deadline') return;
  event.waitUntil(self.registration.showNotification('Central coneMaker',{
    body:kind==='test'?'As notificações da Central estão funcionando neste dispositivo.':'Você tem trabalho com prazo de entrega hoje. Abra a Central para conferir.',
    icon:'/logos/apple-touch-icon.png',tag:kind==='test'?'central-push-test':'central-delivery-deadline',
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const destination=new URL('/central/',self.location.origin);
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const open=clients.find(client=>{const u=new URL(client.url);return u.origin===destination.origin&&u.pathname===destination.pathname;});
    if(open) await open.focus();
    else await self.clients.openWindow(destination.href);
  })());
});
// Sem interceptação de navegação e sem cache de dados privados.
