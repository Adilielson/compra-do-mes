/* Assistente da Despensa: opt-in Web Push e horários, sem alterar a lista local. */
const PUB_VAPID='BO4vJrnlr4_cYdOfYJQn2SNmmuXsYLyIHKlTrKlH-h1GFGGwWxUQCAdbiL3Hzy0ZhSd5zPJ6U1E24U9fb0_3BBE';
const PREFIX='compra-pantry-v1:';
const DEFAULT={enabled:false,reminder_hour:9,frequency_hours:48,timezone:'America/Sao_Paulo',last_reviewed_at:null};
const $=s=>document.querySelector(s);
let prefs={...DEFAULT},userId=null,loading=false,message='Ative os lembretes quando quiser. Você controla o horário e pode desligar a qualquer momento.';
let hasCloud=false,localTimer=null,firstLoaded=false;
function db(){return window.CompraCloud?.getDb?.()||null}
function ss(k,v){try{localStorage.setItem(PREFIX+k,String(v))}catch{}}
function gg(k){try{return localStorage.getItem(PREFIX+k)}catch{return null}}
function show(msg){message=msg;paint()}
function formatLast(s){if(!s)return 'Ainda não conferida';const d=new Date(s);return isNaN(d)?'Ainda não conferida':d.toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}
const isIOS=()=>/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const installed=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const choices=(current,options)=>options.map(([value,label])=>'<option value="'+value+'"'+(String(current)===String(value)?' selected':'')+'>'+label+'</option>').join('');
function paint(){
 const host=$('#compra-pantry-settings');if(!host)return;
 const supported='serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
 const status=prefs.enabled?'Ativados para sua conta':'Desativados';
 const granted=supported&&Notification.permission==='granted';
 const hour=Number(prefs.reminder_hour)||9;
 host.innerHTML='<div class="pantry-setting-head"><h3>🔔 Assistente da Despensa</h3><span class="pantry-pill '+(prefs.enabled?'active':'')+'">'+status+'</span></div>'+
 '<p>Eu te lembro de revisar os produtos que acabaram, para sugerir receitas com sua despensa em dia.</p>'+
 '<div class="pantry-setting-grid"><label>Quando lembrar?<select id="pantry-hour">'+choices(hour,[[7,'07h'],[8,'08h'],[9,'09h'],[10,'10h'],[11,'11h'],[16,'16h'],[17,'17h'],[18,'18h'],[19,'19h']])+'</select></label>'+
 '<label>Se não atualizar há<select id="pantry-frequency">'+choices(prefs.frequency_hours,[[48,'2 dias'],[72,'3 dias'],[168,'7 dias']])+'</select></label></div>'+
 '<small>Última revisão: '+formatLast(prefs.last_reviewed_at)+'</small>'+
 '<div class="pantry-actions"><button type="button" class="button-primary" data-pantry-push="'+(prefs.enabled?'off':'on')+'"'+(loading?' disabled':'')+'>'+(prefs.enabled?'Desativar lembretes':'🔔 Ativar notificações')+'</button><button type="button" class="button-outline" data-pantry-push="review"'+(loading?' disabled':'')+'>✓ Despensa conferida</button></div>'+
 '<p class="pantry-push-status" role="status">'+message+'</p>'+
 (!hasCloud?'<small>Para receber push em outro momento, entre em sua conta na seção “Sua lista na nuvem”. O checklist continua funcionando sem login.</small>':'')+
 (isIOS()&&!installed()?'<small>📱 No iPhone: primeiro abra no Safari e use Compartilhar → Adicionar à Tela de Início; depois ative as notificações pelo atalho instalado.</small>':'')+
 (!supported?'<small>Este navegador não oferece Web Push. O assistente ainda funciona dentro do aplicativo.</small>':'')+
 (prefs.enabled&&!granted?'<small>Seu navegador ainda não autorizou as notificações. Verifique as permissões nas configurações do aparelho.</small>':'');
}
function readChoices(){
 const h=Number($('#pantry-hour')?.value??prefs.reminder_hour),fr=Number($('#pantry-frequency')?.value??prefs.frequency_hours);
 return {reminder_hour:[7,8,9,10,11,16,17,18,19].includes(h)?h:9,frequency_hours:[48,72,168].includes(fr)?fr:48};
}
async function account(){
 const client=db();if(!client)return null;
 const {data,error}=await client.auth.getSession();
 if(error||!data?.session?.user?.id)return null;
 return {client,id:data.session.user.id};
}
async function readPrefs(){
 const a=await account();hasCloud=!!a;
 if(!a){userId=null;prefs={...DEFAULT,last_reviewed_at:gg('lastReviewed')};if(!firstLoaded)show('Entre com sua conta para receber notificações mesmo com o app fechado.');else paint();firstLoaded=true;return}
 if(userId===a.id&&firstLoaded){paint();return}
 userId=a.id;
 const {data,error}=await a.client.from('compra_pantry_preferences').select('*').eq('user_id',a.id).maybeSingle();
 if(error){show('A configuração das notificações não pôde ser carregada. Sua lista não foi afetada.');return}
 prefs={...DEFAULT,...(data||{}),last_reviewed_at:data?.last_reviewed_at||gg('lastReviewed')||null};
 firstLoaded=true;paint();
}
async function writePrefs(fields){
 const a=await account();if(!a)throw Error('Entre na conta da nuvem primeiro.');
 const {data:existing,error:readError}=await a.client.from('compra_pantry_preferences').select('user_id').eq('user_id',a.id).maybeSingle();
 if(readError)throw Error('Falha ao ler suas preferências.');
 const data=existing
  ? await a.client.from('compra_pantry_preferences').update({...fields,updated_at:new Date().toISOString()}).eq('user_id',a.id)
  : await a.client.from('compra_pantry_preferences').insert({user_id:a.id,...fields});
 if(data.error)throw Error('Não foi possível salvar: '+(data.error.message||'tente outra vez'));
 prefs={...prefs,...fields};paint();
}
async function markReviewed(visible=false){
 const now=new Date().toISOString();prefs.last_reviewed_at=now;ss('lastReviewed',now);
 if(visible)show('✓ Despensa conferida! Vou contar o prazo a partir de agora.');
 if(!await account())return;
 try{await writePrefs({last_reviewed_at:now})}catch(e){if(visible)show('Revisão salva no aparelho; não foi possível atualizar a nuvem.')}
}
function stockChanged(){
 // Uma atualização real no estoque conta como revisão. Não incomodar com vários pedidos consecutivos.
 const now=new Date().toISOString();prefs.last_reviewed_at=now;ss('lastReviewed',now);
 clearTimeout(localTimer);
 localTimer=setTimeout(()=>markReviewed(false),1200);
}
async function enable(){
 if(loading)return;
 if(!hasCloud||!userId){show('Primeiro entre com sua conta em “Sua lista na nuvem”, na tela Organizar.');return}
 if(isIOS()&&!installed()){show('No iPhone, instale o Compra do Mês na Tela de Início pelo Safari e abra o ícone instalado para ativar o push.');return}
 if(!('Notification'in window)||!('PushManager'in window)||!('serviceWorker'in navigator)){show('Este navegador não permite notificações push.');return}
 // Importante: solicitar a permissão ANTES de qualquer await (gesto do usuário no iOS).
 let permission=Notification.permission;
 if(permission==='default'){try{permission=await Notification.requestPermission()}catch{permission='denied'}}
 if(permission!=='granted'){show('Notificações não autorizadas. Você pode liberar nas configurações do iPhone/Android.');return}
 loading=true;paint();
 try{
  const a=await account();
  if(!a)throw Error('Sua sessão expirou. Entre novamente.');
  const reg=await navigator.serviceWorker.ready;
  let sub=await reg.pushManager.getSubscription();
  if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:PUB_VAPID});
  const d=sub.toJSON();
  if(!d.endpoint||!d.keys?.auth||!d.keys?.p256dh)throw Error('Assinatura incompleta');
  const {error}=await a.client.from('compra_pantry_push_subscriptions').upsert({user_id:a.id,endpoint:d.endpoint,keys:d.keys,enabled:true,updated_at:new Date().toISOString()},{onConflict:'user_id,endpoint'});
  if(error)throw Error('Não foi possível registrar este celular.');
  const choice=readChoices(),last=prefs.last_reviewed_at||new Date().toISOString();
  await writePrefs({...choice,enabled:true,timezone:'America/Sao_Paulo',last_reviewed_at:last});
  show('✅ Ativado! Você receberá lembrete apenas após ficar '+(choice.frequency_hours/24)+' dias sem revisar o estoque. O primeiro aviso será no horário escolhido.');
 }catch(e){show('Não foi possível ativar push: '+(e.message||'verifique conexão e permissões'))}
 finally{loading=false;paint()}
}
async function disable(){
 if(loading)return;
 loading=true;paint();
 try{await writePrefs({enabled:false});show('Lembretes desativados. Você pode reativar quando quiser.')}
 catch(e){show(e.message||'Não foi possível salvar a alteração.')}
 finally{loading=false;paint()}
}
async function saveOptions(){
 const choice=readChoices();
 try{if(await account())await writePrefs(choice);else prefs={...prefs,...choice};show('Preferências atualizadas.')}
 catch(e){show('Não foi possível salvar as preferências.')}
}
document.addEventListener('click',e=>{
 const btn=e.target.closest('[data-pantry-push]');if(!btn)return;
 const action=btn.dataset.pantryPush;
 if(action==='on')enable();
 else if(action==='off')disable();
 else if(action==='review')markReviewed(true);
});
document.addEventListener('change',e=>{if(e.target.matches('#pantry-hour,#pantry-frequency'))saveOptions()});
window.addEventListener('compra:render',paint);
window.CompraPantry={stockChanged,review:()=>markReviewed(true)};
const initialize=()=>{
 const client=db();
 if(client)client.auth.onAuthStateChange(()=>{setTimeout(()=>{userId=null;readPrefs()},0)});
 readPrefs().catch(()=>show('Não foi possível acessar o perfil de notificações.'));
};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initialize,{once:true});else initialize();
