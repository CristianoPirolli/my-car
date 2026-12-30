-- Quem pode ver e mexer em quê.
select t.as_user(t.id('ana'));
select t.eq('carro particular não aparece no grupo', jsonb_array_length(public.car_home() -> 'cars'), 0);
select t.fails('nem os registros', format('select public.car_list_events(%L)', t.id('car')), '%não encontrado%');
select t.fails('nem as viagens', format('select public.car_list_trips(%L)', t.id('car')), '%não encontrado%');
select t.fails('nem a vaga', format('select public.car_set_parked(%L, 1, 1, null)', t.id('car')), '%não encontrado%');

select t.as_user(t.id('cris'));
insert into storage.objects (bucket_id, name) values ('car-receipts', t.id('car') || '/a.jpg');
select public.car_save(jsonb_build_object('id', t.id('car'), 'name', 'Corsa', 'initial_km', 248000, 'group_id', t.id('casal')));
select t.as_user(t.id('ana'));
select t.eq('dividido com o grupo, aparece', jsonb_array_length(public.car_home() -> 'cars'), 1);
select t.eq('e a foto também', (select count(*) from storage.objects), 1::bigint);
select t.ev('10000000-0000-0000-0000-000000000010', jsonb_build_object('kind', 'expense', 'category', 'Lavagem', 'date', t.day(0), 'total_cents', 5000,
  'finance', '{"mode":"mine"}'::jsonb));
select t.fails('registro alheio não se edita', format('select t.ev(''10000000-0000-0000-0000-000000000001'', %L)',
  jsonb_build_object('kind', 'fuel', 'date', t.day(-30), 'km', 247500, 'milliliters', 1)), '%Só quem fez%');
select t.fails('nem se apaga', 'select public.car_delete_event(''10000000-0000-0000-0000-000000000001'')', '%Só quem fez%');
select t.fails('só o dono muda o carro', format('select public.car_save(%L)', jsonb_build_object('id', t.id('car'), 'name', 'X', 'initial_km', 1)), '%Só o dono%');
select t.fails('ou apaga', format('select public.car_delete(%L)', t.id('car')), '%Só o dono%');

select t.as_user(t.id('cris'));
select public.car_delete_event('10000000-0000-0000-0000-000000000010');
select t.as_user(t.id('ana'));
select t.eq('dono apaga o registro, mas o gasto da Ana fica com ela', (select count(*) from jsonb_array_elements(t.mine() -> 'entries')), 1::bigint);

select t.as_user(t.id('intruso'));
select t.eq('intruso não vê carro', jsonb_array_length(public.car_home() -> 'cars'), 0);
select t.eq('nem foto', (select count(*) from storage.objects), 0::bigint);
select t.fails('nem envia foto', format('insert into storage.objects (bucket_id, name) values (''car-receipts'', %L)', t.id('car') || '/b.jpg'), '%row-level security%');
select t.fails('pasta estranha é recusada', 'insert into storage.objects (bucket_id, name) values (''car-receipts'', ''x/b.jpg'')', '%row-level security%');
select t.fails('nem lê tabela', 'select * from public.cars', '%permission denied%');
select t.fails('nem as chaves', 'select * from app.car_secrets', '%permission denied%');
select t.fails('nem pede os avisos', 'select public.car_due_reminders(''x'', false)', '%permission denied%');

-- O dono sai do grupo: o carro vai junto.
select t.as_user(t.id('cris'));
select public.leave_group(t.id('casal'));
select t.as_user(t.id('ana'));
select t.eq('dono saiu do grupo, carro some para os outros', jsonb_array_length(public.car_home() -> 'cars'), 0);

reset role;
select t.eq('RLS ligado em todas as tabelas',
  (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity), 0::bigint);
select t.eq('ninguém escreve direto', (select count(*) from information_schema.role_table_grants
  where table_schema = 'public' and (table_name = 'cars' or table_name like 'car\_%') and grantee in ('anon', 'authenticated')), 0::bigint);
select t.eq('quem não entrou não chama nada', (select count(*) from pg_proc
  where pronamespace in ('public'::regnamespace, 'app'::regnamespace) and has_function_privilege('anon', oid, 'execute')), 0::bigint);
