# Schema esperado pelo DR5 Manager — reconstrução para conferência

> **ATENÇÃO: este documento NÃO é o schema real do banco e NÃO deve ser
> executado no banco de produção.** Ele foi reconstruído em 2026-12-18 a
> partir do código do aplicativo (`src/main.js`) e do README, porque o
> arquivo `supabase/schema.sql` citado no README não está no repositório.
> Serve para conferir o que o app espera encontrar no Supabase e como
> referência de backup. O banco de produção já existe e funciona
> (login e painel confirmados); rodar SQL de criação por cima dele pode
> quebrar dados e permissões.

## Tabelas e colunas que o código usa

Tipos são inferências a partir do uso no código; confirmar no banco real.

### `profiles`
- `id` — uuid, ligado ao usuário do Supabase Auth (`auth.users`)
- `display_name` — texto (nome exibido; ex.: Douglas, Carlos, Caio, Ninja, Silas)
- `role` — texto; o valor `'admin'` libera Financeiro e distribuição de tarefas

### `rooms`
- `id` — numérico (o código converte com `Number(...)` ao reservar)
- `name` — texto (ex.: Sala 03)
- `kind` — texto
- `priority` — texto

### `clients`
- `id` — identificador
- `name` — texto
- `contact` — texto (pode ficar vazio)
- `created_by` — id do usuário que cadastrou

### `projects`
- `id` — identificador
- `client_id` — referência a `clients`
- `name` — texto
- `kind` — texto (CD promocional, EP / álbum, Single, Serviço avulso)
- `tracks` — número de faixas
- `status` — texto; o painel trata `Concluído` e `Arquivado` como fechados.
  O status inicial definido na criação **não aparece no código** (vem da RPC
  abaixo) e precisa ser confirmado no banco.
- `deadline` — data, opcional
- `created_by` — **incerto**: o código não grava essa coluna ao criar projeto
  (a criação é via RPC); se ela existir, o botão Editar também aparece para
  o criador, não só para o admin.

### `tasks`
- `id` — identificador
- `project_id` — referência a `projects`
- `title` — texto
- `assignee` — id do usuário responsável, opcional (nulo = não atribuído)
- `track_number` — número, opcional
- `deadline` — data, opcional
- `status` — texto (Pendente, Em andamento, Bloqueada, Em revisão, Concluída)
- `notes` — texto de observações

### `bookings`
- `id` — identificador
- `room_id` — referência a `rooms` (numérico)
- `professional_id` — id do usuário profissional
- `project_id` — referência a `projects`, opcional (nulo = sem projeto)
- `service` — texto (Produção musical, Captação, Edição, Afinação vocal,
  Mixagem, Masterização)
- `starts_at` / `ends_at` — data/hora com fuso
- `created_by` — id do usuário que reservou
- **Constraint de exclusão esperada**: sobreposição de horário na mesma sala
  ou do mesmo profissional deve ser rejeitada pelo banco com erro `23P01`
  (o código trata esse código como "Horário ocupado").

### `project_finance` (somente admin)
- `project_id` — referência a `projects`, único (o código faz upsert com
  conflito em `project_id`)
- `contract_amount` — valor contratado
- `updated_at` — data/hora da última alteração

### `finance_entries` (somente admin)
- `id` — identificador
- `project_id` — referência a `projects`
- `label` — descrição do lançamento
- `kind` — tipo em texto livre (ex.: cachê, custo operacional)
- `amount` — valor
- `paid` — booleano (pago ou não)

## Funções RPC que o código chama

### `create_project_with_amount(p_client_id, p_name, p_kind, p_tracks, p_deadline, p_amount)`
Espera-se que crie o projeto e o respectivo registro em `project_finance`
com o valor contratado, de forma atômica — assim o valor não fica visível
para não-admins na tabela `projects`.

### `apply_cd15_template(p_project_id)`
Espera-se que substitua os lançamentos do projeto pelo modelo CD de
R$ 3.000 descrito no README (Carlos produção R$ 700, Caio captação vocal
R$ 150, Silas afinação R$ 300, Douglas mixagem R$ 450, Douglas edição e
masterização R$ 360, saxofonista R$ 200, custos operacionais R$ 350).

## Regras de permissão (RLS) esperadas, conforme o README

- Todos os usuários da equipe leem clientes, projetos, tarefas, agenda e salas.
- Somente o admin lê/grava `project_finance` e `finance_entries` — inclusive
  direto pela API, não só escondendo a aba na tela.
- Somente o admin distribui tarefas e altera responsável/status de tarefas
  de outras pessoas; cada profissional altera somente `status` e `notes`
  das próprias tarefas.
- **A confirmar no banco real**: quem pode editar cliente/projeto/reserva
  (a tela mostra Editar para admin ou criador; se a RLS for mais restrita,
  o erro do Supabase aparece para o usuário), e quem pode chamar as RPCs.
- Cadastro público desligado no Auth; usuários criados/convidado pelo admin.
- Realtime (`supabase_realtime`) habilitado para `clients`, `projects`,
  `tasks`, `bookings`, `project_finance` e `finance_entries`.

## Como exportar o schema real do Supabase (para substituir este documento)

1. Instale a CLI do Supabase e faça login: `supabase login`.
2. Vincule ao projeto (o ref fica em Project Settings → General):
   `supabase link --project-ref SEU_PROJECT_REF`.
3. Exporte só a estrutura, sem dados:
   `supabase db dump --schema public -f supabase/schema.sql`.
4. Revise o arquivo antes de commitar: ele não deve conter senhas, chaves
   nem dados de clientes. Nunca commite a connection string do banco.
5. Guarde também, fora do repositório público, um backup dos dados
   (Database → Backups no painel, conforme o plano).

Alternativa sem CLI: no painel do Supabase, use Table Editor para conferir
colunas e Authentication/Database → Policies para conferir as regras RLS,
anotando as divergências em relação a este documento.
