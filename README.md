# Férias da Liderança DSI

Aplicação web para gerenciar férias dos líderes e visualizar o calendário macro.

- **Front-end:** HTML/CSS/JS puro (sem build)
- **Banco e login:** Supabase (plano gratuito), com login Google
- **Hospedagem:** Cloudflare Pages (gratuito, uso corporativo permitido)

## Perfis
- **Líder:** vê o calendário completo e lança/edita apenas as próprias férias.
- **Admin:** além disso, lança férias de qualquer líder e cadastra/desativa líderes.

Só entra quem estiver cadastrado na tabela `leaders`. Conta Google fora da lista recebe "Acesso não autorizado".

---

## 1. Criar o projeto no Supabase (gratuito)
1. Acesse https://supabase.com, crie uma conta e um novo projeto (região: South America - São Paulo).
2. Em **SQL Editor**, cole e execute todo o conteúdo de `supabase/schema.sql`.
3. No mesmo arquivo, descomente o `insert` do primeiro admin, troque pelos seus dados (e-mail corporativo) e execute.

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
Edite `config.js` com a URL do projeto e a chave **anon public** (em *Project Settings > API*).
Nunca use a chave `service_role` no front-end.

## 5. Publicar no Cloudflare Pages (gratuito)
1. Crie uma conta em https://dash.cloudflare.com e vá em **Workers & Pages > Create > Pages**.
2. Escolha **Upload assets** e envie a pasta `ferias-app` (ou conecte um repositório Git).
3. Pronto: o app fica em `https://<nome>.pages.dev`. Esse endereço vai na configuração do passo 3.
4. O arquivo `_headers` aplica HTTPS obrigatório e cabeçalhos de segurança (CSP, anti-clickjacking).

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
├── index.html        # telas (login, calendário, lançamento, admin)
├── app.js            # lógica e chamadas ao Supabase
├── styles.css
├── config.js         # URL e chave pública do Supabase
├── _headers          # cabeçalhos de segurança (Cloudflare Pages / Netlify)
├── README.md
└── supabase/
    └── schema.sql    # tabelas, regras RLS e funções
```
# vacation-planner
