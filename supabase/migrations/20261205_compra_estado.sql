-- Compra do Mês: estados versionados por conta autenticada.
-- Executar APENAS em projeto Supabase dedicado. Não mexer em bancos de outros apps.
create table if not exists public.compra_estado (
  user_id uuid primary key references auth.users(id) on delete cascade,
  dados jsonb not null,
  revisao bigint not null default 1 check (revisao >= 1),
  alterado_em timestamptz not null default now(),
  constraint compra_estado_objeto check (
    jsonb_typeof(dados) = 'object'
    and jsonb_typeof(dados->'products') = 'array'
    and jsonb_typeof(dados->'categories') = 'array'
    and jsonb_typeof(dados->'subcategories') = 'array'
  ),
  constraint compra_estado_tamanho check (octet_length(dados::text) <= 8388608)
);

create table if not exists public.compra_historico (
  user_id uuid not null references auth.users(id) on delete cascade,
  revisao bigint not null,
  dados jsonb not null,
  guardado_em timestamptz not null default now(),
  primary key(user_id,revisao)
);

alter table public.compra_estado enable row level security;
alter table public.compra_historico enable row level security;

create policy compra_estado_ver_proprio on public.compra_estado
  for select to authenticated using ((select auth.uid()) = user_id);
create policy compra_estado_criar_proprio on public.compra_estado
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy compra_estado_atualizar_proprio on public.compra_estado
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy compra_historico_ver_proprio on public.compra_historico
  for select to authenticated using ((select auth.uid()) = user_id);
create policy compra_historico_criar_proprio on public.compra_historico
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy compra_historico_limpar_proprio on public.compra_historico
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Escrita atômica com controle de revisão; impede sobrescrita silenciosa.
create or replace function public.compra_salvar_estado(
  p_revisao_esperada bigint,
  p_dados jsonb
) returns table(nova_revisao bigint, salvo_em timestamptz)
language plpgsql security invoker set search_path=public as $$
declare
  v_usuario uuid := (select auth.uid());
  v_revisao bigint;
  v_dados_anteriores jsonb;
  v_salvo_em timestamptz;
begin
  if v_usuario is null then raise exception 'LOGIN_OBRIGATORIO' using errcode='28000'; end if;
  if p_revisao_esperada is null or p_revisao_esperada < 0 then
    raise exception 'REVISAO_INVALIDA' using errcode='22023';
  end if;
  if p_dados is null or jsonb_typeof(p_dados)<>'object'
    or jsonb_typeof(p_dados->'products')<>'array'
    or jsonb_typeof(p_dados->'categories')<>'array'
    or jsonb_typeof(p_dados->'subcategories')<>'array'
    or octet_length(p_dados::text)>8388608 then
    raise exception 'DADOS_INVALIDOS' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_usuario::text,0));
  select e.revisao,e.dados into v_revisao,v_dados_anteriores
    from public.compra_estado e where e.user_id=v_usuario for update;
  if found then
    if v_revisao<>p_revisao_esperada then
      raise exception 'VERSAO_DIVERGENTE' using errcode='40001';
    end if;
    insert into public.compra_historico(user_id,revisao,dados)
      values(v_usuario,v_revisao,v_dados_anteriores)
      on conflict(user_id,revisao) do nothing;
    update public.compra_estado
      set dados=p_dados,revisao=v_revisao+1,alterado_em=now()
      where user_id=v_usuario returning revisao,alterado_em into v_revisao,v_salvo_em;
    delete from public.compra_historico
      where user_id=v_usuario and revisao < v_revisao-20;
  else
    if p_revisao_esperada<>0 then
      raise exception 'VERSAO_DIVERGENTE' using errcode='40001';
    end if;
    insert into public.compra_estado(user_id,dados,revisao)
      values(v_usuario,p_dados,1)
      returning revisao,alterado_em into v_revisao,v_salvo_em;
  end if;
  nova_revisao:=v_revisao; salvo_em:=v_salvo_em;
  return next;
end; $$;

revoke all on function public.compra_salvar_estado(bigint,jsonb) from public, anon;
grant execute on function public.compra_salvar_estado(bigint,jsonb) to authenticated;
