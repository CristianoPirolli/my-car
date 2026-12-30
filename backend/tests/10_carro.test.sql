-- Carro, quilometragem, cuidados, registros e ligação com o Nossas Contas.
create function t.day(n int) returns text language sql as $$ select (app.today_br() + n)::text $$;
create function t.task(p_name text) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.car_home() -> 'cars' -> 0 -> 'tasks') x where x ->> 'name' = p_name $$;
create function t.odo(k text) returns text language sql as $$ select public.car_home() -> 'cars' -> 0 -> 'odometer' ->> k $$;
create function t.ev(p_id text, p_more jsonb) returns uuid language sql as $$
  select public.car_save_event(jsonb_build_object('id', p_id, 'car_id', t.id('car')) || p_more) $$;
grant execute on all functions in schema t to public;
grant execute on function app.today_br() to authenticated;

select t.as_user(t.id('cris'));
select t.put('car', public.car_save('{"name":"Corsa","model":"Wind","year":1996,"initial_km":248000}')::text);
select t.eq('carro nasce com os cuidados', jsonb_array_length(public.car_home() -> 'cars' -> 0 -> 'tasks'), 16);
select t.eq('sem histórico, o prazo é desconhecido', t.task('Correia dentada e tensor') ->> 'status', 'unknown');
select t.eq('começa na km informada', t.odo('km_now'), '248000');

-- A km inicial é aproximada: a primeira leitura real manda, mesmo se menor.
select t.ev('10000000-0000-0000-0000-000000000001', jsonb_build_object('kind', 'fuel', 'date', t.day(-30),
  'km', 247500, 'milliliters', 30000, 'total_cents', 18000));
select t.eq('leitura real substitui a aproximada', t.odo('km_now'), '247500');
select t.ev('10000000-0000-0000-0000-000000000002', jsonb_build_object('kind', 'fuel', 'date', t.day(-10),
  'km', 248100, 'milliliters', 40000, 'total_cents', 24000));
select t.eq('ritmo: 600 km em 20 dias', t.odo('km_per_day'), '30.0');
select t.eq('estimativa: 248100 + 30 x 10', t.odo('km_now'), '248400');

select t.fails('km menor que a de um registro anterior', format(
  'select t.ev(''10000000-0000-0000-0000-000000000003'', %L)', jsonb_build_object('kind', 'km', 'date', t.day(0), 'km', 240000)),
  '%marcava 248.100 km%');
select t.fails('data no futuro', format(
  'select t.ev(''10000000-0000-0000-0000-000000000003'', %L)', jsonb_build_object('kind', 'km', 'date', t.day(5), 'km', 249000)), '%futuro%');

-- GPS: conta quando passa da projeção.
select public.car_save_trip(jsonb_build_object('id', '20000000-0000-0000-0000-000000000001', 'car_id', t.id('car'),
  'started_at', now() - interval '2 hours', 'ended_at', now(), 'meters', 500000, 'path', '[[-27.1,-51.5],[-27.2,-51.6]]'::jsonb));
select t.eq('viagem gravada puxa a estimativa', t.odo('km_now'), '248600');

-- Serviço zera o cuidado. Vence por km ou por tempo, o que vier antes.
select t.ev('10000000-0000-0000-0000-000000000004', jsonb_build_object('kind', 'service', 'date', t.day(-20), 'km', 247700,
  'total_cents', 15000, 'tasks', jsonb_build_array(t.task('Óleo do motor e filtro') ->> 'id')));
select t.eq('próximo óleo', t.task('Óleo do motor e filtro') ->> 'next_km', '252700');
select t.eq('óleo em dia', t.task('Óleo do motor e filtro') ->> 'status', 'ok');
select t.ev('10000000-0000-0000-0000-000000000005', jsonb_build_object('kind', 'km', 'date', t.day(0), 'km', 252300));
select t.eq('faltando 400 km, avisa', t.task('Óleo do motor e filtro') ->> 'status', 'soon');
select t.ev('10000000-0000-0000-0000-000000000005', jsonb_build_object('kind', 'km', 'date', t.day(0), 'km', 252700));
select t.eq('chegou na km, venceu', t.task('Óleo do motor e filtro') ->> 'status', 'late');
select t.eq('reenviar não duplica', jsonb_array_length(public.car_list_events(t.id('car'))), 4);
select t.fails('serviço com item precisa de km', format('select t.ev(''10000000-0000-0000-0000-000000000006'', %L)',
  jsonb_build_object('kind', 'service', 'date', t.day(0), 'tasks', jsonb_build_array(t.task('Bateria') ->> 'id'))), '%quilometragem%');

-- Pelo tempo
select public.car_save_task(t.task('Bateria') || jsonb_build_object('last_date', (app.today_br() - interval '37 months')::date));
select t.eq('bateria venceu pelo tempo', t.task('Bateria') ->> 'status', 'late');
select public.car_save_task(t.task('Seguro') || jsonb_build_object('due_date', t.day(20)));
select t.eq('documento avisa 30 dias antes', t.task('Seguro') ->> 'status', 'soon');
select public.car_save_task(t.task('Seguro') || jsonb_build_object('due_date', t.day(0)));
select t.eq('vencendo hoje ainda não venceu', t.task('Seguro') ->> 'status', 'soon');

-- Nossas Contas
reset role;
create function t.mine() returns jsonb language sql as $$ select public.month_overview(null, app.today_br()) $$;
create function t.group_month(p uuid) returns jsonb language sql as $$ select public.month_overview(p, app.today_br()) $$;
grant execute on all functions in schema t to public;
select t.as_user(t.id('cris'));
select t.put('fuel', '10000000-0000-0000-0000-000000000007');
select t.ev(t.get('fuel'), jsonb_build_object('kind', 'fuel', 'date', t.day(0), 'km', 252700, 'milliliters', 20000,
  'total_cents', 12345, 'finance', '{"mode":"mine"}'::jsonb));
select t.eq('gasto aparece no mês', (t.entry(t.mine(), 'Corsa: combustível') ->> 'amount_cents'), '12345');
select t.eq('na categoria certa', t.entry(t.mine(), 'Corsa: combustível') ->> 'category', 'Transporte');
select t.eq('já pago', t.entry(t.mine(), 'Corsa: combustível') ->> 'paid_at' is not null, true);
select t.eq('uma vez só', (select count(*) from jsonb_array_elements(t.mine() -> 'entries')), 1::bigint);

select t.put('casal', public.create_group('Casal', 'none')::text);
select t.put('code', public.create_invite(t.id('casal')) ->> 'code');
select t.as_user(t.id('ana'));
select public.redeem_invite(t.get('code'), 'none');
select t.as_user(t.id('cris'));
select public.answer_invite((public.my_home() -> 'groups' -> 0 -> 'invites' -> 0 ->> 'id')::uuid, true);

select t.ev(t.get('fuel'), jsonb_build_object('kind', 'fuel', 'date', t.day(0), 'km', 252700, 'milliliters', 20000,
  'total_cents', 12345, 'finance', jsonb_build_object('mode', 'group', 'group_id', t.id('casal'))));
select t.eq('dividido: parte do Cris', t.share(t.group_month(t.id('casal')), 'Corsa: combustível', t.id('cris')), 6173::bigint);
select t.eq('dividido: parte da Ana', t.share(t.group_month(t.id('casal')), 'Corsa: combustível', t.id('ana')), 6172::bigint);
select t.ev(t.get('fuel'), jsonb_build_object('kind', 'fuel', 'date', t.day(0), 'km', 252700, 'milliliters', 20000,
  'total_cents', 12345, 'payment', 'card', 'finance', '{"mode":"mine"}'::jsonb));
select t.eq('no cartão, sai do Nossas Contas', (select count(*) from jsonb_array_elements(t.mine() -> 'entries')), 0::bigint);
select t.ev(t.get('fuel'), jsonb_build_object('kind', 'fuel', 'date', t.day(0), 'km', 252700, 'milliliters', 20000,
  'total_cents', 12345, 'finance', '{"mode":"mine"}'::jsonb));
select public.car_delete_event(t.id('fuel'));
select t.eq('apagar o registro apaga o gasto', (select count(*) from jsonb_array_elements(t.mine() -> 'entries')), 0::bigint);
