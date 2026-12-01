-- Rode UMA vez, depois das migrations, trocando pelos seus dados.
-- O e-mail precisa ser o da conta Google usada no login (em minúsculas).
insert into public.leaders (name, email, area, role)
values ('Seu Nome', 'seu.email@suaempresa.com.br', 'DSI', 'admin');
