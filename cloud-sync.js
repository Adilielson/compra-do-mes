/* Compra do Mês — sincronização opcional. Nenhum dado local é apagado ao entrar.
 * A primeira migração só acontece por escolha explícita. Chave pública, sem service_role.
 */
import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.3/+esm';

const config=window.COMPRA_SUPABASE;
const bridge=window.CompraStateBridge;
if(!config?.url || !config?.publishableKey || !bridge){
  console.warn('Compra do Mês: sincronização indisponível. Modo local preservado.');
} else {
  const db=createClient(config.url,config.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  const prefix='compra-cloud-v1:';
  const KEY_ID=prefix+'usuario', KEY_REV=prefix+'revisao',KEY_DIRTY=prefix+'pendente',KEY_FINGERPRINT=prefix+'impressao';
  const $=s=>document.querySelector(s);
  const escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const valid=s=>s&&Array.isArray(s.products)&&Array.isArray(s.categories)&&Array.isArray(s.subcategories);
  const info=s=>`${s?.products?.length||0} itens (${s?.products?.filter(p=>p.have).length||0} em casa)`;
  const get=k=>{try{return localStorage.getItem(k)}catch{return null}};
  const set=(k,v)=>{try{localStorage.setItem(k,String(v))}catch{}};
  const del=k=>{try{localStorage.removeItem(k)}catch{}};
  let user=null,revision=0,linked=false,pending=false,conflict=false,working=false,delay=null,recovering=false;
  let status='Entre com sua conta para proteger a lista na nuvem.';
  const setStatus=s=>{status=s;paint()};
  const snapshot=()=>JSON.parse(JSON.stringify(bridge.get()));
  // Identificador curto para detectar alterações locais feitas mesmo quando a nuvem não carregou.
  function fingerprint(x){const str=JSON.stringify(x);let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619);}return str.length+':'+(h>>>0).toString(16);}
  function archive(reason){
    try{
      const item={reason,created_at:new Date().toISOString(),data:snapshot()};
      localStorage.setItem(prefix+'backup:'+Date.now(),JSON.stringify(item));
      const keys=Object.keys(localStorage).filter(k=>k.startsWith(prefix+'backup:')).sort();
      keys.slice(0,Math.max(keys.length-3,0)).forEach(k=>localStorage.removeItem(k));
    }catch{ /* O botão Backup JSON permanece disponível no menu Organizar. */ }
  }
  function markPending(){
    if(!linked||!user)return;
    pending=true;set(KEY_DIRTY,'1');setStatus('Salvo neste aparelho. Sincronização pendente…');
    clearTimeout(delay);delay=setTimeout(()=>push(),850);
  }
  function setRev(r){
    revision=Number(r);linked=true;pending=false;conflict=false;
    set(KEY_ID,user.id);set(KEY_REV,revision);set(KEY_FINGERPRINT,fingerprint(bridge.get()));del(KEY_DIRTY);
  }
  async function fetchRemote(){
    const {data,error}=await db.from('compra_estado').select('dados,revisao,alterado_em').eq('user_id',user.id).maybeSingle();
    if(error)throw error;return data;
  }
  function decideLink(){
    linked=get(KEY_ID)===user.id;
    revision=linked?Number(get(KEY_REV)||0):0;
    pending=linked&&get(KEY_DIRTY)==='1';
    conflict=false;
  }
  async function startSession(current){
    if(!current?.id)return;
    // Não reconfigurar a sessão quando o token é renovado para o mesmo usuário.
    const changed=user?.id!==current.id;
    user=current;
    if(changed)decideLink();
    try{
      const remote=await fetchRemote();
      if(!remote){setStatus('Sua conta ainda não tem estoque. Use “Enviar este aparelho” após conferir sua lista.');return;}
      if(!valid(remote.dados)){setStatus('A lista na nuvem não está em formato válido. Nenhum dado local foi alterado.');return;}
      if(!linked){setStatus(`Encontrada lista na nuvem: ${info(remote.dados)}. Escolha se deseja usar essa lista ou enviar a deste aparelho.`);return;}
      // Quando alterações ocorreram sem o módulo de nuvem, não carregar outra lista automaticamente.
      if(!pending && get(KEY_FINGERPRINT)!==fingerprint(bridge.get())){
        conflict=true;
        setStatus('Existem alterações neste aparelho que não estão confirmadas na nuvem. Faça backup e escolha qual versão manter.');
        return;
      }
      if(pending){
        if(revision!==Number(remote.revisao)){conflict=true;setStatus('Conflito: há alterações noutro dispositivo. Faça backup e escolha a versão correta.');}
        else{setStatus('Sincronizando alterações pendentes…');await push();}
      }else if(revision!==Number(remote.revisao)){
        archive('Antes de carregar atualização da nuvem');
        bridge.replace(remote.dados);setRev(remote.revisao);setStatus('Lista atualizada com as alterações da nuvem ✓');
      }else if(JSON.stringify(bridge.get())!==JSON.stringify(remote.dados)){
        // Segurança: mesma revisão, conteúdo distinto. Nunca sobrescrever silenciosamente.
        conflict=true;setStatus('Lista deste aparelho difere da nuvem. Escolha qual manter. Nada foi apagado.');
      }else setStatus('Lista sincronizada na nuvem ✓');
    }catch(e){console.warn('Falha de leitura do estoque',e?.code);setStatus('Sem acesso à nuvem agora. A lista local continua disponível.');}
  }
  async function push(){
    if(!user||working||!linked||!pending||conflict||!navigator.onLine)return;
    working=true;const captured=snapshot(),serialized=JSON.stringify(captured);
    setStatus('Gravando na nuvem…');
    try{
      const {data,error}=await db.rpc('compra_salvar_estado',{p_revisao_esperada:revision,p_dados:captured});
      if(error)throw error;
      const nr=Array.isArray(data)?data[0]?.nova_revisao:data?.nova_revisao;
      if(!Number.isFinite(Number(nr)))throw Error('Revisão inválida');
      setRev(nr);
      if(JSON.stringify(bridge.get())!==serialized){markPending();}
      else setStatus('Alterações salvas na nuvem ✓');
    }catch(e){
      pending=true;set(KEY_DIRTY,'1');
      if(e.code==='40001'||/VERSAO_DIVERGENTE/.test(e.message||'')){
        conflict=true;setStatus('Conflito entre aparelhos. Escolha qual lista manter antes de sincronizar.');
      }else setStatus('Sem sincronização no momento. Sua alteração está salva neste aparelho.');
    }finally{working=false;paint()}
  }
  async function chooseUpload(){
    if(!user||working)return;
    working=true;
    try{
      const remote=await fetchRemote(), local=snapshot();
      const warning=remote
        ? `A nuvem já tem ${info(remote.dados)}. Substituir pela lista deste aparelho (${info(local)})? Uma revisão anterior ficará no histórico.`
        : `Sua nuvem está vazia. Confirme que ESTA é a lista correta (${info(local)}) antes de enviá-la.`;
      if(!confirm(warning))return;
      if(remote && prompt('Para substituir a lista na nuvem, digite SUBSTITUIR:')!=='SUBSTITUIR')return;
      archive('Antes de enviar lista local à nuvem');
      const {data,error}=await db.rpc('compra_salvar_estado',{p_revisao_esperada:remote?.revisao||0,p_dados:local});
      if(error)throw error;
      const nr=Array.isArray(data)?data[0]?.nova_revisao:data?.nova_revisao;
      setRev(nr);
      if(JSON.stringify(bridge.get())!==JSON.stringify(local))markPending();
      else setStatus('Lista deste aparelho enviada à nuvem ✓');
    }catch(e){setStatus(e.code==='40001'?'A lista na nuvem mudou. Confira antes de tentar novamente.':'Falha ao enviar; dados locais preservados.');}
    finally{working=false;paint()}
  }
  async function chooseDownload(){
    if(!user||working)return;
    working=true;
    try{
      const remote=await fetchRemote();
      if(!remote||!valid(remote.dados))return setStatus('Não há lista válida na nuvem.');
      if(!confirm(`Usar a lista da nuvem (${info(remote.dados)}) neste aparelho? Uma cópia da lista local será preservada.`))return;
      archive('Antes de substituir pelo estoque na nuvem');
      bridge.replace(remote.dados);setRev(remote.revisao);setStatus('Lista da nuvem carregada neste aparelho ✓');
    }catch{setStatus('Não foi possível baixar a lista. Nada foi alterado.');}
    finally{working=false;paint()}
  }
  function paint(){
    const el=$('#compra-cloud-panel');if(!el)return;
    el.innerHTML=`<h3>☁️ Sua lista na nuvem</h3>`+
      (user
      ? recovering
        ? `<p>Defina sua nova senha para concluir a recuperação.</p><div class="cloud-inputs"><label>Nova senha<input type="password" id="cloud-new-password" minlength="8" autocomplete="new-password" placeholder="Mínimo de 8 caracteres"></label></div><div class="cloud-actions"><button type="button" data-cloud="newpassword">Salvar nova senha</button></div>`
        : `<p>Conta: <strong>${escapeHTML(user.email||'Conectada')}</strong></p><div class="cloud-actions"><button type="button" data-cloud="pull">Usar lista da nuvem</button><button type="button" data-cloud="push">Enviar este aparelho</button><button type="button" data-cloud="check">Conferir sincronização</button><button type="button" data-cloud="logout">Sair</button></div>`
      : `<p>Crie uma conta ou entre com seu e-mail e senha. Sua lista atual ficará preservada até você escolher qual enviar à nuvem.</p><div class="cloud-inputs"><label>E-mail<input id="cloud-email" type="email" autocomplete="email" placeholder="seu@email.com"></label><label>Senha<input id="cloud-password" type="password" autocomplete="current-password" minlength="8" placeholder="Mínimo de 8 caracteres"></label></div><div class="cloud-actions"><button type="button" data-cloud="login">Entrar</button><button type="button" data-cloud="register">Criar conta</button><button type="button" data-cloud="reset">Esqueci a senha</button></div>`)+
      `<p class="cloud-status" role="status">${escapeHTML(status)}</p><small>Antes do primeiro envio, abra o atalho onde suas marcações estão corretas e toque em “Baixar backup”. Nunca apague o atalho antigo sem conferir a lista na nuvem.</small>`;
  }
  document.addEventListener('click',async e=>{
    const btn=e.target.closest('[data-cloud]');if(!btn)return;
    const action=btn.dataset.cloud;
    btn.disabled=true;
    try{
      if(['login','register','reset'].includes(action)){
        const email=$('#cloud-email')?.value.trim()||'',password=$('#cloud-password')?.value||'';
        if(!/^\S+@\S+\.\S+$/.test(email)){setStatus('Informe um e-mail válido.');return;}
        if(action==='reset'){
          const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
          setStatus(error?'Não foi possível enviar o e-mail de recuperação.':'Verifique seu e-mail para recuperar a senha.');
        }else if(password.length<8)setStatus('Use uma senha de pelo menos 8 caracteres.');
        else if(action==='login'){
          const {error}=await db.auth.signInWithPassword({email,password});
          setStatus(error?'Não foi possível entrar. Confira e-mail, senha e confirmação da conta.':'Conta conectada. Confira sua lista antes de importar.');
        }else{
          const {data,error}=await db.auth.signUp({email,password,options:{emailRedirectTo:location.origin+location.pathname}});
          setStatus(error?'Não foi possível criar a conta. Verifique se o envio de e-mails está configurado.':data?.session?'Conta criada e conectada. Confira a lista antes de enviar.':'Conta solicitada. Confirme seu e-mail e depois entre pelo aplicativo.');
        }
      }else if(action==='newpassword'){
        const password=$('#cloud-new-password')?.value||'';
        if(password.length<8){setStatus('Use uma senha de no mínimo 8 caracteres.');return;}
        const {error}=await db.auth.updateUser({password});
        if(error)setStatus('Não foi possível alterar a senha. Reabra o link de recuperação e tente novamente.');
        else {recovering=false;setStatus('Senha alterada com sucesso. Entre pelo atalho com sua nova senha.');}
      }else if(action==='push')await chooseUpload();
      else if(action==='pull')await chooseDownload();
      else if(action==='check'&&user)await startSession(user);
      else if(action==='logout'){
        await db.auth.signOut();user=null;linked=false;pending=false;revision=0;conflict=false;
        del(KEY_ID);del(KEY_REV);del(KEY_DIRTY);del(KEY_FINGERPRINT);
        setStatus('Saiu da conta. A lista local continua no aparelho.');
      }
    }catch{setStatus('Ocorreu um erro de conexão. Seus dados locais continuam salvos.');}
    finally{btn.disabled=false;paint()}
  });
  window.CompraCloud={localChanged:markPending,getDb:()=>db};
  window.addEventListener('compra:render',paint);
  window.addEventListener('online',()=>{if(user)startSession(user)});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&user)startSession(user)});
  db.auth.onAuthStateChange((event,session)=>{
    if(event==='PASSWORD_RECOVERY'){recovering=true;user=session?.user||user;paint();return;}
    if(event==='SIGNED_IN'&&session?.user){setTimeout(()=>startSession(session.user),0)}
  });
  db.auth.getSession().then(({data})=>data?.session?.user?startSession(data.session.user):paint()).catch(()=>paint());
  paint();
}