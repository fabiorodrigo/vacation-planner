// Configuração do projeto Supabase (ferias-lideranca-dsi, sa-east-1).
// A chave publishable pode ficar no front-end: a segurança vem das regras RLS do banco.
// NUNCA coloque a chave "service_role" aqui.
window.APP_CONFIG = {
  SUPABASE_URL: 'https://rqrtvjtwkcfvytdntoic.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_WtbGrY_ThB3KaD31Rkpp4g_RMEnIdnT',
  ALLOWED_DOMAIN: 'gmail.com', // dica de conta no login Google; use o domínio corporativo em produção
  // Endereço que serve /feed/*.ics. Vazio = o próprio endereço do app (o Worker serve os dois).
  // Só preencha se o feed ficar em outro domínio (sem barra no final).
  FEED_BASE_URL: ''
};
