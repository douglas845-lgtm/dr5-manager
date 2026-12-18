# DR5 Manager — primeira base on-line

Este projeto é uma **base funcional inicial**, não um sistema empresarial pronto para implantação sem testes. Inclui login por e-mail/senha (com recuperação de senha por e-mail), clientes, projetos híbridos, tarefas, reservas de salas, regras de permissão no banco e financeiro administrativo com a tabela-base aprovada de R$ 3.000.

## 1. O que precisa

- Computador com Node.js LTS e Git instalados.
- Conta Supabase (banco e autenticação).
- Conta GitHub (repositório privado).
- Conta de hospedagem compatível com uso comercial, como Vercel Pro ou outra plataforma.

## 2. Criar o banco e a autenticação

1. Acesse https://supabase.com/dashboard e crie um projeto novo, em uma região próxima.
2. O arquivo `supabase/schema.sql` **não está neste repositório**. O documento `supabase/SCHEMA-ESPERADO.md` descreve as tabelas, funções e permissões que o aplicativo espera, reconstruídas a partir do código, e explica como exportar o schema real do Supabase. **Não execute SQL de criação no banco de produção que já está no ar.** Para um projeto novo, primeiro exporte/recupere o schema real conforme esse documento.
3. Em **Authentication → Users**, crie/convide os cinco usuários (Douglas, Carlos, Caio, Ninja e Silas). Use e-mails reais e não compartilhe senhas. Se criar contas pelo painel, ajuste o nome de exibição posteriormente no SQL Editor.
4. No **SQL Editor**, depois de confirmar o e-mail de Douglas, execute, substituindo pelo e-mail real:

```sql
update public.profiles set role='admin', display_name='Douglas'
where id = (select id from auth.users where email='EMAIL_REAL_DO_DOUGLAS');
```

5. Atualize o nome dos demais profissionais com SQL semelhante, **sem** alterar `role`:

```sql
update public.profiles set display_name='Carlos' where id=(select id from auth.users where email='EMAIL_REAL_DO_CARLOS');
```

Repita para Caio, Ninja e Silas. Confira o resultado:

```sql
select display_name, role from public.profiles order by display_name;
```

6. Em **Authentication → Providers → Email**, configure para **não permitir novos cadastros públicos**, usando somente convites/criação administrativa. Verifique o envio e confirmação de e-mails. Configure **Authentication → URL Configuration** com a URL real de produção e, se necessário, a URL de desenvolvimento.
7. Em **Database → Publications**, habilite as tabelas `clients`, `projects`, `tasks`, `bookings`, `project_finance`, `finance_entries` para **supabase_realtime** (se ainda não estiverem). A sincronização em tempo real também depende de a publicação estar ativa.

**Atenção:** os comandos SQL do painel são operações administrativas. Nunca coloque a chave `service_role` no navegador ou em variáveis `VITE_`.

## 3. Configurar e testar no computador

Na raiz deste projeto:

```bash
npm install
cp .env.example .env
```

No Windows, copie manualmente `.env.example` para `.env` se o comando `cp` não funcionar. No painel do Supabase, procure **Project Settings → API** (os nomes podem variar). Preencha `.env` com a **Project URL** e a chave **publishable** ou a chave legada **anon**, nunca `service_role`:

```env
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=SUA_CHAVE_PUBLICAVEL_OU_ANON
```

Execute:

```bash
npm run dev
```

Abra o endereço local exibido. Entre com uma das contas criadas. Teste dois navegadores simultaneamente com contas diferentes. Faça também a compilação:

```bash
npm run build
```

## 4. Publicar (exemplo com GitHub e Vercel)

1. Crie um **repositório privado** no GitHub. Não envie `.env` nem senhas ao GitHub.
2. Na pasta do projeto execute:

```bash
git init
git add .
git commit -m "DR5 Manager - base online"
git branch -M main
git remote add origin URL_DO_SEU_REPOSITORIO_PRIVADO
git push -u origin main
```

3. Na plataforma de hospedagem, crie um projeto importando o repositório. O framework deve ser detectado como **Vite**, com build `npm run build` e pasta de saída `dist`.
4. Cadastre as variáveis de ambiente `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no painel da hospedagem e faça o deploy.
5. Acesse a URL HTTPS gerada. Configure essa URL como URL do site nas configurações de autenticação do Supabase.
6. Teste de novo os cinco logins e as permissões antes de usar com dados reais. Para acesso via iPhone, Safari → Compartilhar → Adicionar à Tela de Início.

**A Vercel Hobby não deve ser usada para operação comercial; verifique as condições do plano comercial ou escolha outra hospedagem.** Os custos e limites podem mudar.

## 5. Testes indispensáveis de segurança e operação

- Carlos consegue cadastrar cliente e projeto, mas não vê `project_finance` ou `finance_entries` diretamente na API.
- Carlos consegue ver tarefa de Caio, mas não consegue alterar seu status ou responsável.
- Caio consegue mudar **somente** `status` e `notes` das próprias tarefas.
- Uma reserva de Sala 03 das 10h às 12h bloqueia uma segunda reserva sobreposta nessa sala.
- O mesmo profissional não pode constar em duas reservas sobrepostas, mesmo em salas diferentes.
- Douglas pode distribuir tarefas e abrir o Financeiro; os outros não conseguem acessar os dados financeiros nem pela API.
- Os arquivos de áudio de clientes não devem ser colocados no repositório. Armazenamento privado de áudio, versões de faixas, relatórios fiscais e backups automatizados exigem etapa adicional.

## 6. Limitações desta versão inicial

- Ainda não importa automaticamente registros do HTML v3 local. Exporte o backup no protótipo antigo antes de migrar e faça uma importação assistida depois.
- Inclui edição de clientes, projetos (incluindo status), tarefas (admin edita título/responsável/faixa/prazo; responsável altera status e observações), reservas e lançamentos financeiros. Ainda não inclui exclusão de clientes/projetos, módulo de receitas/parcelas, agenda de feriados, relatórios e notificações push. A estrutura pode ser ampliada.
- A aba Financeiro permite aplicar o modelo-base, lançar/editar/excluir valores manualmente e marcar pagamentos; a aplicação do modelo **substitui** os lançamentos anteriores daquele projeto.
- Auditoria básica de banco registra inclusão/alteração/exclusão, mas deve ser ampliada para registrar diffs e políticas de retenção.
- A interface atual é um ponto de partida, não uma cópia integral do visual do HTML v3.
- O manifesto PWA permite instalação pela tela inicial em navegadores compatíveis, mas **não** oferece cache/off-line completo ou notificações push.
- O valor da margem prevista é `valor contratado - cachês - custos registrados`. Impostos ou despesas extras podem reduzi-la.

## 7. Modelo financeiro incluído

- Carlos produção: R$ 700
- Caio captação vocal: R$ 150
- Silas afinação: R$ 300
- Douglas mixagem: R$ 450
- Douglas edição e masterização: R$ 360
- Saxofonista: R$ 200
- Custos operacionais estimados: R$ 350
- Margem estimada: R$ 490
- Total do CD: R$ 3.000

## 8. Antes de operar comercialmente

Configure backup e restauração, autenticação com senhas fortes/MFA para o administrador, domínio HTTPS, controle de custos, política de proteção de dados de clientes conforme LGPD e revisão técnica de segurança. Proteja o repositório e evite cadastrar dados reais até concluir os testes.
