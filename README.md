# Compra do Mês

Aplicativo web instalável (PWA) para organizar o estoque doméstico, mostrar o que falta comprar e sugerir pratos conforme os ingredientes disponíveis.

**Aplicativo publicado:** https://compra-do-mes.vercel.app

## Funcionalidades

- **Início:** itens marcados = disponíveis em casa; desmarcados = comprar.
- **Comprar:** exibe somente os produtos faltantes e permite marcá-los como adquiridos.
- **Receitas:** ideias para café da manhã, almoço, lanche e jantar; ingredientes, quantidades, preparo e links para receitas brasileiras.
- **Organizar:** cadastro de produtos, categorias e subcategorias, incluindo imagens.
- **PWA:** atalhos na tela inicial, cache para uso offline e convite de instalação.

## Executar

Esta versão do repositório contém uma publicação **autocontida** do aplicativo em `index.html` (inclusive miniaturas e receitas), sem dependências de terceiros ou etapa de compilação.

Em um computador, rode:

```bash
python3 -m http.server 8080
```

Abra http://localhost:8080.

## Deploy

O projeto Vercel **existente** é `compra-do-mes`. Para manter o domínio e os dados locais dos usuários, conecte **este repositório ao projeto existente**, não crie outro. Framework: Other; Root Directory: `./`; sem comandos de build.

Não é preciso alterar o aplicativo publicado para simplesmente versionar este código.

## Aviso de dados

**Ainda não há Supabase neste repositório.** O aplicativo salva a lista do usuário em `localStorage`. No iOS, Safari e atalhos instalados podem ter espaços de armazenamento diferentes. Não apague o atalho antigo nem os dados do Safari antes de exportar o backup JSON.

Antes de conectar sincronização na nuvem, implemente:
1. Login do usuário/família e isolamento por RLS no Supabase.
2. Importação do backup existente **sem sobrescrever dados por engano**.
3. Sincronização e histórico de alterações entre dispositivos.

Nunca coloque `service_role`, tokens privados ou dados pessoais no repositório público.

## Arquivos

- `index.html`: interface completa, imagens e lógica.
- `manifest.webmanifest`: informações do PWA.
- `sw.js`: cache offline.
- `icon.svg`: ícone de instalação.
- `vercel.json`: configurações de cache.

Código do projeto: https://github.com/Adilielson/compra-do-mes


## Supabase — sincronização de estoque (dez/2026)

Banco dedicado em `sa-east-1`, com Auth, RLS por conta e histórico de 20 revisões. O banco já recebeu a migração em `supabase/migrations/`.

**Atenção:** a primeira importação NUNCA é automática. No atalho que contém o estoque correto: abra **Organizar**, clique **Baixar backup**, entre com a conta e clique **Enviar este aparelho**. Em outro celular use a mesma conta e **Usar lista da nuvem**.

**E-mail:** o Supabase Free de teste só envia mensagens a membros autorizados da organização. Para cadastro e recuperação de senha dos demais familiares, configure SMTP personalizado em **Supabase → Authentication → SMTP Settings**.

Arquivos: `cloud-sync.js` (sincronização), `supabase-config.js` (somente chave publicável), `supabase/migrations/` (schema reproduzível). O app continua funcionando sem internet; alterações são sincronizadas após retorno da conexão quando a conta já está vinculada.
