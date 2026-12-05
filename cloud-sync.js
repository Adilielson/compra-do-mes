/* Sincronização opcional do Compra do Mês.
 * Nenhum envio automático inicial: a pessoa escolhe a lista correta antes de migrar.
 * Requer projeto Supabase com a migração de estoque e Auth por e-mail.
 */
(async () => {
  'use strict';
  const config = window.COMPRA_SUPABASE || {};
  const bridge = window.CompraStateBridge;
  if (!bridge || !config.url || !config.publishableKey ||
      !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(config.url)) return;
  const $ = id => document.getElementById(id);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[ch]);
  const get = k => { try {return localStorage.getItem(k);} catch (_) {return null;} };
  const set = (k,v) => { try {localStorage.setItem(k,String(v));} catch (_) {} };
  const del = k => { try {localStorage.removeItem(k);} catch (_) {} };
  const valid = d => d && Array.isArray(d.products) &&
    Array.isArray(d.categories) && Array.isArray(d.subcategories);
  const count = d => (d?.products?.length || 0) + ' produtos, ' +
    (d?.products?.filter(x=>x.have).length || 0) + ' em casa';
  const OWNER='compra-cloud-owner-v1', REV='compra-cloud-rev-v1',
        DIRTY='compra-cloud-dirty-v1';
  let sb, user=null, revision=0, linked=false, dirty=false,
      busy=false, conflicted=false, savingTimer=null, otpEmail='';
  let status='Faça login para usar sua lista na nuvem.';
  const paint = () => {
    const target=$('compra-cloud-panel');
    if(!target) return;
    let body='';
    if(!user) {
      body='<p>Entre com seu e-mail para sincronizar a mesma lista entre aparelhos.</p>'+
        '<div class="cloud-form"><input type="email" id="cloud-email" autocomplete="email" placeholder="Seu e-mail" aria-label="Seu e-mail"><button data-cloud="send">Enviar código</button></div>'+
        '<div class="cloud-form"><input id="cloud-otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="Código de 6 dígitos" aria-label="Código"><button data-cloud="verify">Entrar</button></div>';
    } else {
      body='<p>Conta: <strong>'+escape(user.email||'Conectada')+'</strong></p>'+
        '<div class="cloud-actions">'+
        '<button data-cloud="upload">Enviar lista deste celular</button>'+
        '<button data-cloud="download">Usar lista da nuvem</button>'+
        '<button data-cloud="refresh">Verificar sincronização</button>'+
        '<button data-cloud="logout">Sair</button></div>';
    }
    target.innerHTML='<h3>☁️ Minha lista na nuvem</h3>'+body+
      '<p class="cloud-message" role="status">'+escape(status)+'</p>'+
      '<small>Na primeira migração, abra o atalho com a lista correta e toque em “Enviar lista deste celular”. Guarde um backup antes. Nada será substituído automaticamente.</small>';
  };
  function note(message) {status=message; paint();}
  function backup(reason) {
    try {
      const prefix='compra-cloud-backup-';
      const key=prefix+new Date().toISOString();
      localStorage.setItem(key,JSON.stringify({reason,date:new Date().toISOString(),data:bridge.get()}));
      const keys=Object.keys(localStorage).filter(k=>k.startsWith(prefix)).sort();
      for(const old of keys.slice(0,Math.max(0,keys.length-3))) localStorage.removeItem(old);
    } catch (_) { /* O backup exportado manualmente continua disponível. */ }
  }
  const readRemote = async () => {
    const {data,error}=await sb.from('compra_estado')
      .select('dados,revisao,alterado_em').eq('user_id',user.id).maybeSingle();
    if(error) throw error;
    return data;
  };
  function adoptRev(next) {
    revision=Number(next);
    set(OWNER,user.id); set(REV,revision); del(DIRTY);
    linked=true;dirty=false;conflicted=false;
  }
  function localChanged() {
    if(!user||!linked||conflicted)return;
    dirty=true;set(DIRTY,'1');
    note('Alteração salva neste celular. Sincronização pendente.');
    clearTimeout(savingTimer);
    savingTimer=setTimeout(()=>sendChanges(),900);
  }
  async function sendChanges() {
    if(!user||!linked||busy||conflicted||!dirty||!navigator.onLine)return;
    busy=true;const snapshot=JSON.stringify(bridge.get());
    note('Salvando mudanças na nuvem…');
    try {
      const {data,error}=await sb.rpc('compra_salvar_estado',{
        p_revisao_esperada:revision,p_dados:JSON.parse(snapshot)
      });
      if(error)throw error;
      const next=Array.isArray(data)?data[0]?.nova_revisao:data?.nova_revisao;
      if(!Number.isInteger(Number(next)))throw Error('Revisão inválida.');
      adoptRev(next);
      if(JSON.stringify(bridge.get())!==snapshot) localChanged();
      else note('Lista salva na nuvem ✓');
    } catch(e) {
      dirty=true;set(DIRTY,'1');
      if(e?.code==='40001'||/VERSAO_DIVERGENTE/i.test(e?.message||'')) {
        conflicted=true;
        note('Conflito: a nuvem foi alterada em outro aparelho. Escolha manualmente qual lista manter.');
      } else note('Sem conexão com a nuvem. Sua alteração continua salva neste aparelho.');
    } finally {busy=false;}
  }
  async function refresh() {
    if(!user||busy)return;
    linked=get(OWNER)===user.id;
    revision=linked?Number(get(REV)||0):0;
    dirty=linked&&get(DIRTY)==='1';
    try {
      const remote=await readRemote();
      if(!remote) {
        note('Sua conta ainda não tem uma lista. No aparelho correto, use “Enviar lista deste celular”.');
        return;
      }
      if(!valid(remote.dados)) {
        note('O conteúdo na nuvem tem formato inválido. A lista local foi preservada.');
        return;
      }
      if(!linked) {
        note('A nuvem já contém '+count(remote.dados)+'. Escolha se deseja importar ou enviar esta lista.');
        return;
      }
      if(dirty) {
        if(revision!==remote.revisao) {
          conflicted=true;
          note('Conflito entre aparelhos. Faça backup e escolha qual versão manter.');
        } else await sendChanges();
        return;
      }
      if(revision!==remote.revisao) {
        backup('Antes de carregar versão mais recente da nuvem');
        bridge.replace(remote.dados);
        adoptRev(remote.revisao);
        note('Lista atualizada com os dados da nuvem ✓');
      } else note('Sincronizado com a nuvem ✓');
    } catch (_) {note('Não foi possível consultar a nuvem. Sua lista local continua preservada.');}
  }
  async function upload() {
    if(!user||busy)return;
    let remote;
    try {remote=await readRemote();} catch (_) {return note('Não foi possível verificar a nuvem. Nada foi enviado.');}
    const message=remote
      ? 'Existe uma lista na nuvem ('+count(remote.dados)+'). Substituir por ESTA lista ('+count(bridge.get())+')? O histórico será preservado.'
      : 'Enviar ESTA lista ('+count(bridge.get())+') para a nuvem? Verifique se está no atalho do iPhone com os dados corretos.';
    if(!confirm(message)) return;
    busy=true;backup('Antes de enviar lista deste aparelho');
    try {
      const {data,error}=await sb.rpc('compra_salvar_estado',{
        p_revisao_esperada:remote?.revisao??0,
        p_dados:bridge.get()
      });
      if(error)throw error;
      const next=Array.isArray(data)?data[0]?.nova_revisao:data?.nova_revisao;
      if(!Number.isInteger(Number(next)))throw Error('Revisão inválida.');
      adoptRev(next);note('Lista deste celular enviada à nuvem ✓');
    } catch(e) {
      note(e?.code==='40001'?'A lista mudou em outro aparelho. Nenhum dado foi substituído.':'Falha ao enviar. A lista local foi preservada.');
    } finally {busy=false;}
  }
  async function download() {
    if(!user||busy)return;
    try {
      const remote=await readRemote();
      if(!remote||!valid(remote.dados))return note('Ainda não existe uma lista válida na nuvem.');
      if(!confirm('Carregar '+count(remote.dados)+' da nuvem neste aparelho? Uma cópia local será guardada.'))return;
      backup('Antes de substituir pelo estado da nuvem');
      bridge.replace(remote.dados);
      adoptRev(remote.revisao);
      note('Lista importada da nuvem ✓');
    } catch (_) {note('Não foi possível importar. Seus dados locais permanecem preservados.');}
  }
  async function sendOtp(email) {
    if(!/^\S+@\S+\.\S+$/.test(email))return note('Informe um e-mail válido.');
    otpEmail=email;
    const {error}=await sb.auth.signInWithOtp({email,options:{shouldCreateUser:true}});
    note(error?'Erro ao enviar o código. Confira a configuração de autenticação.':'Código enviado. Verifique seu e-mail e digite os seis dígitos.');
  }
  async function verifyOtp(code) {
    if(!otpEmail||!/^\d{6}$/.test(code))return note('Informe o código de 6 dígitos enviado para seu e-mail.');
    const {error}=await sb.auth.verifyOtp({email:otpEmail,token:code,type:'email'});
    if(error)note('Código inválido ou vencido. Solicite outro.');
  }
  try {
    const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.3/+esm');
    sb=createClient(config.url,config.publishableKey,{auth:{
      persistSession:true,autoRefreshToken:true,detectSessionInUrl:false
    }});
  } catch (_) {
    note('Não foi possível carregar a sincronização; o modo local continua funcionando.');
    return;
  }
  window.CompraCloud={
    localChanged,
    pauseForImport:()=>{
      linked=false;dirty=false;conflicted=true;
      del(OWNER);del(REV);del(DIRTY);
      note('Backup restaurado no aparelho. Se desejar enviar à nuvem, confirme manualmente.');
    }
  };
  window.addEventListener('compra:render',paint);
  window.addEventListener('online',()=>{if(user&&linked)refresh();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&user&&linked)refresh();});
  document.addEventListener('click',async e=>{
    const b=e.target.closest('[data-cloud]');
    if(!b)return;
    const action=b.getAttribute('data-cloud');
    b.disabled=true;
    try{
      if(action==='send')await sendOtp($('cloud-email')?.value.trim()||'');
      else if(action==='verify')await verifyOtp($('cloud-otp')?.value.trim()||'');
      else if(action==='upload')await upload();
      else if(action==='download')await download();
      else if(action==='refresh')await refresh();
      else if(action==='logout'){
        await sb.auth.signOut();user=null;linked=false;conflicted=false;dirty=false;
        del(OWNER);del(REV);del(DIRTY);note('Sessão encerrada; lista continua salva no aparelho.');
      }
    }catch(_){note('Operação não concluída. Confira a conexão.');}
    finally{b.disabled=false;paint();}
  });
  sb.auth.onAuthStateChange((event,session)=>{
    if(event==='SIGNED_OUT'){user=null;note('Faça login para salvar na nuvem.');return;}
    if(event==='SIGNED_IN'&&session?.user){
      user=session.user; setTimeout(()=>refresh(),0);
    }
  });
  sb.auth.getSession().then(({data})=>{
    user=data?.session?.user||null;
    if(user) refresh(); else paint();
  }).catch(()=>paint());
})();
