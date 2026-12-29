import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
// @deno-types="npm:@types/web-push@3.6.4"
import webPush from 'npm:web-push@3.6.7';

const origin='https://conemaker.com.br';
const url=Deno.env.get('SUPABASE_URL')!;
const anon=Deno.env.get('SUPABASE_ANON_KEY')!;
const settings={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,settings);
const auth=createClient(url,anon,settings);
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
const reply=(status:number,value:unknown)=>Response.json(value,{status,headers});
type Keys={publicKey:string;privateKey:string};
type Device={endpoint:string;keys:{p256dh:string;auth:string};owner_id?:string};

function validEndpoint(value:unknown):value is string {
  if(typeof value!=='string'||value.length<20||value.length>1900) return false;
  try {
    const u=new URL(value);
    const allowed=u.hostname.endsWith('.push.apple.com')||['fcm.googleapis.com','updates.push.services.mozilla.com','push.services.mozilla.com'].includes(u.hostname);
    return allowed&&u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!u.hash&&u.href===value&&u.pathname!=='/';
  } catch{return false;}
}
async function rpc(name:string,args:Record<string,unknown>) {
  const {data,error}=await admin.rpc(name,args);
  if(error) throw error;
  return data;
}
async function vapid(create=false):Promise<Keys|null> {
  const pair=await rpc('central_push_vapid',{p_candidate:null});
  return pair || (create?await rpc('central_push_vapid',{p_candidate:webPush.generateVAPIDKeys()}):null);
}
const device=(owner:string,action:string,endpoint:string,keys:Device['keys']|null=null)=>rpc('central_push_device',{p_owner:owner,p_action:action,p_endpoint:endpoint,p_keys:keys});
async function send(subscription:Device,pair:Keys,owner:string,test=false) {
  if(!validEndpoint(subscription.endpoint)) return false;
  const payload=JSON.stringify({kind:test?'test':'deadline'});
  try {
    await webPush.sendNotification({endpoint:subscription.endpoint,keys:subscription.keys},payload,{
      TTL:test?120:36000,timeout:7000,urgency:'normal',
      vapidDetails:{subject:origin+'/central/',publicKey:pair.publicKey,privateKey:pair.privateKey},
    });
    return true;
  } catch(error) {
    const code=(error as {statusCode?:number}).statusCode;
    if(code===404||code===410) await device(owner,'disable',subscription.endpoint).catch(()=>{});
    return false;
  }
}

Deno.serve(async(req)=>{
  if(req.method==='OPTIONS') return req.headers.get('origin')===origin?new Response(null,{status:204,headers}):reply(403,{error:'origin'});
  if(req.method!=='POST') return reply(405,{error:'method'});
  try {
    if(Number(req.headers.get('content-length'))>4096) return reply(413,{error:'size'});
    const raw=await req.text();
    if(raw.length>4096) return reply(413,{error:'size'});
    let input;
    try{input=JSON.parse(raw);}catch{return reply(400,{error:'body'});}
    if(!input||typeof input!=='object') return reply(400,{error:'body'});
    const action=input.action;
    if(action==='dispatch') {
      const dispatch=req.headers.get('x-central-dispatch');
      if(!dispatch||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(dispatch)) return reply(403,{error:'access'});
      let devices;
      try{devices=await rpc('central_push_claim',{p_dispatch:dispatch});}
      catch(error){if((error as {code?:string}).code==='42501') return reply(403,{error:'access'});throw error;}
      if(Array.isArray(devices)&&devices.length) {
        const pair=await vapid();
        if(!pair) return reply(503,{error:'unavailable'});
        await Promise.all(devices.map((d:Device)=>send(d,pair,d.owner_id!)));
      }
      return reply(202,{accepted:true});
    }
    if(req.headers.get('origin')!==origin) return reply(403,{error:'origin'});
    const bearer=req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if(!bearer) return reply(401,{error:'access'});
    const {data:{user},error}=await auth.auth.getUser(bearer);
    if(error||!user) return reply(401,{error:'access'});
    const session=createClient(url,anon,{...settings,global:{headers:{Authorization:`Bearer ${bearer}`}}});
    const allowed=await session.rpc('central_can_access');
    if(allowed.error||allowed.data!==true) return reply(403,{error:'access'});
    if(action==='key') return reply(200,{publicKey:(await vapid(true))!.publicKey});
    const endpoint=input.endpoint;
    if(!validEndpoint(endpoint)) return reply(400,{error:'endpoint'});
    const owner=user.id;
    if(action==='save') {
      const p256dh=String(input.keys?.p256dh??'').replace(/=+$/,''), key=String(input.keys?.auth??'').replace(/=+$/,'');
      if(!/^[A-Za-z0-9_-]{87}$/.test(p256dh)||!/^[A-Za-z0-9_-]{22}$/.test(key)) return reply(400,{error:'subscription'});
      await device(owner,'save',endpoint,{p256dh,auth:key});
      return reply(200,{active:true});
    }
    if(action==='status') return reply(200,{active:await device(owner,'status',endpoint)});
    if(action==='disable') {await device(owner,'disable',endpoint);return reply(200,{active:false});}
    if(action==='test') {
      const subscribed=await device(owner,'test',endpoint), pair=await vapid();
      if(!subscribed||!pair) return reply(409,{error:'device_or_rate'});
      return await send(subscribed,pair,owner,true)?reply(200,{accepted:true}):reply(502,{error:'push_unavailable'});
    }
    return reply(400,{error:'action'});
  } catch {return reply(503,{error:'unavailable'});}
});
