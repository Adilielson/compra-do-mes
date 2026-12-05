# Supabase no Compra do Mês — implantação segura

**Situação:** código de integração preparado na branch feature/supabase-sync.
**Não está ativo na produção** até conexão de um projeto Supabase, execução da migração e testes.

## Passos para ativação
1. Conecte o Supabase ao ChatGPT e autorize explicitamente o projeto dedicado ao Compra do Mês.
2. Crie/seleciona um projeto EXCLUSIVO para este app. Não usar o banco das outras aplicações.
3. Aplique `supabase/migrations/20261205_compra_estado.sql` no banco.
4. Em Authentication, permita login por e-mail e configure template de OTP com código `{{ .Token }}`, SMTP e domínio do app.
5. Defina `https://compra-do-mes.vercel.app` como endereço autorizado em Authentication → URL Configuration.
6. Insira a Project URL e **publishable key** no arquivo `supabase-config.js`. A publishable key é pública; NUNCA adicione uma service_role, secret key ou senha ao GitHub.
7. Teste em uma prévia do Vercel com dois navegadores, uma conta de login e políticas de Row Level Security (RLS) ativas.
8. Só depois faça merge em `main` e publique o mesmo domínio.

## Migração obrigatória antes de usar em produção
- No **atalho antigo do iPhone**, abra a lista com marcações corretas.
- Entre em **Organizar → Baixar backup** e salve o JSON no iCloud Drive.
- Não exclua o atalho antigo, não limpe o armazenamento e não instale um segundo atalho para migrar dados.
- No atalho com a lista correta, faça login com código por e-mail e selecione **Enviar lista deste celular**.
- Só depois, no Safari ou outro aparelho, entre na mesma conta e clique **Usar lista da nuvem**.
- A primeira importação não acontece automaticamente. As versões locais são arquivadas antes da substituição.

## Esquema
- `compra_estado`: snapshot JSON das categorias, subcategorias, produtos, fotos próprias e marcações, por `auth.uid()`.
- `compra_historico`: histórico limitado a 20 revisões por usuário.
- `compra_salvar_estado`: gravação transacional com revisão esperada para bloquear sobrescritas simultâneas.
- Políticas RLS exigem usuário autenticado e restringem cada registro ao próprio dono.

## Como funciona
- No uso local, o aplicativo continua gravando sob `localStorage['compra-do-mes-v1']`.
- Depois da primeira migração manual, edições gravam no aparelho e, com internet, na nuvem.
- Se outro dispositivo alterou a nuvem, a sincronização sinaliza conflito e exige que o usuário escolha qual versão manter.
- Dados do PWA instalado separadamente não podem ser lidos automaticamente do Safari. Migre a partir do atalho onde estão as marcações corretas.
- A primeira versão usa **uma conta compartilhada entre seus aparelhos**. Para contas separadas de vários familiares editarem o mesmo estoque, é necessário ampliar o esquema com grupos familiares e permissões.

## Limitações atuais
- Banco ainda não criado/conectado nesta conversa.
- Integração com Supabase não validada em ambiente real; não mesclar antes de testes.
- Dados JSON com muitas fotos personalizadas podem ultrapassar o limite de 8 MiB; nesse caso, migrar imagens para Supabase Storage.
- O catálogo de receitas continua independente da sincronização; usa o mesmo estado de produtos disponível.

## Documentação oficial
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/reference/javascript/auth-signinwithotp
