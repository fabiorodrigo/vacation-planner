# Férias da Liderança DSI

Aplicação web para gerenciar férias dos líderes e visualizar o calendário macro.

- **Front-end:** HTML/CSS/JS puro (sem build)
- **Banco e login:** Supabase (plano gratuito), com login Google
- **Hospedagem:** Cloudflare Workers com arquivos estáticos (plano gratuito). O mesmo Worker serve o app e o feed de calendário `.ics` em `/feed/<token>.ics`

## Perfis
- **Líder:** vê o calendário completo e lança/edita apenas as próprias férias.
- **Admin:** além disso, lança férias de qualquer líder e cadastra/desativa líderes.

Só entra quem estiver cadastrado na tabela `leaders`. Conta Google fora da lista recebe "Acesso não autorizado".

---

## 1. Criar o projeto no Supabase (gratuito)
1. Acesse https://supabase.com, crie uma conta e um novo projeto (região: South America - São Paulo).
2. Em **SQL Editor**, execute **em ordem** os arquivos de `supabase/migrations/` (o nome começa pela data/hora).
3. Edite `supabase/primeiro_admin.sql` com seus dados (e-mail da conta Google, em minúsculas) e execute uma única vez.

> As migrations são a fonte da verdade do banco e refletem exatamente o que está aplicado em produção.
> Para mudar o banco, crie um arquivo novo `AAAAMMDDHHMMSS_descricao.sql` — nunca edite um já aplicado.

### Dados de demonstração (opcional)
Para ver o app funcionando com dados fictícios, rode `supabase/demo/seed_demo.sql` no SQL Editor.
Ele cria 12 líderes (DSI e DIT, um desativado), 29 períodos de férias entre 2026 e 2027 — com picos
acima do limite de simultâneos, canceladas e períodos em curso — e 2 links de calendário.
Pode rodar mais de uma vez: a demo anterior é apagada antes.

Os registros fictícios usam e-mails `@demo.invalid` e feeds com rótulo `DEMO`. Eles não fazem login;
você vê tudo pelo seu usuário admin. **Antes do uso real**, rode `supabase/demo/limpar_demo.sql`
(remove só os dados de demonstração).

## 2. Criar o cliente OAuth no Google Cloud
1. Acesse https://console.cloud.google.com, crie um projeto.
2. **APIs e serviços > Tela de consentimento OAuth**: tipo **Interno** (se a empresa usa Google Workspace, isso restringe o login às contas da própria organização).
3. **Credenciais > Criar credenciais > ID do cliente OAuth** → tipo *Aplicativo da Web*.
4. Em **URIs de redirecionamento autorizados**, adicione:
   `https://SEU-PROJETO.supabase.co/auth/v1/callback`
5. Copie o **Client ID** e o **Client Secret**.

## 3. Ativar o Google no Supabase
1. **Authentication > Providers > Google**: ative e cole Client ID e Client Secret.
2. **Authentication > URL Configuration**:
   - *Site URL*: a URL final do app (ex.: `https://ferias-dsi.pages.dev`)
   - *Redirect URLs*: a mesma URL.

## 4. Configurar o app
Edite `config.js` com a URL do projeto e a chave **publishable/anon** (em *Project Settings > API*).
Nunca use a chave `service_role` no front-end.

- `ALLOWED_DOMAIN`: domínio sugerido no login Google (troque `gmail.com` pelo domínio corporativo em produção).
- `FEED_BASE_URL`: deixe vazio; os links `.ics` usam o próprio endereço do app. Só preencha se o feed ficar em outro domínio.

## 5. Publicar no Cloudflare Workers (gratuito)
Pré-requisito: Node 18+ e uma conta em https://dash.cloudflare.com.

```bash
npx wrangler login
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npm run deploy
```

- O app fica em `https://ferias-dsi.<sua-conta>.workers.dev`. Esse endereço vai na configuração do passo 3.
- A chave `service_role` fica **só** como segredo do Worker: ele a usa para ler o feed sem login, validando o token do link.
- `.assetsignore` impede que `worker/`, `supabase/`, testes e arquivos locais sejam publicados como estáticos.
- Os cabeçalhos de segurança (CSP, anti-clickjacking, HSTS) são aplicados pelo Worker; `_headers` mantém os mesmos valores caso o app seja servido por Cloudflare Pages/Netlify.
- Para testar localmente: crie `.dev.vars` com `SUPABASE_URL=...` e `SUPABASE_SERVICE_ROLE_KEY=...` (já está no `.gitignore`) e rode `npm run dev`.

## Testes
```bash
npm test
```
Cobrem o gerador `.ics` (datas de dia inteiro, escape e dobra de linha da RFC 5545).

---

## Estabilidade e segurança: pontos de atenção
- **Pausa do Supabase gratuito:** projetos gratuitos são pausados após 7 dias sem atividade. Para evitar, use um ping semanal (ex.: GitHub Actions agendado) ou migre para o plano Pro quando for oficializar o uso.
- **Segurança dos dados:** a proteção está no banco (RLS). Mesmo que alguém veja o código do front-end, não consegue ler ou alterar dados sem estar na tabela `leaders`.
- **Dados pessoais:** nomes e e-mails de colaboradores são dados pessoais. Vale alinhar com o time de privacidade/LGPD antes do uso em produção.
- **Backup:** o Supabase gratuito não tem backup automático com retenção longa. Recomenda-se exportar a tabela `vacations` periodicamente (CSV pelo painel).
- **Testar antes:** valide com 2 ou 3 contas (líder comum, admin e uma conta não cadastrada).

## Estrutura
```
ferias-app/
├── index.html         # telas (login, calendário, lançamento, admin)
├── app.js             # lógica e chamadas ao Supabase
├── styles.css
├── config.js          # URL e chave pública do Supabase
├── _headers           # cabeçalhos de segurança (se servido por Pages/Netlify)
├── wrangler.toml      # configuração do Worker
├── worker/
│   ├── index.js       # serve o app e o feed /feed/<token>.ics
│   └── ics.mjs        # gerador iCalendar (RFC 5545)
├── tests/ics.test.mjs
└── supabase/
    ├── migrations/        # histórico do banco (aplicar em ordem)
    ├── primeiro_admin.sql # cadastro inicial do admin
    └── demo/              # dados fictícios: seed_demo.sql e limpar_demo.sql
```
