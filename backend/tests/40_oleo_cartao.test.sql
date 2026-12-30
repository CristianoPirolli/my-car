-- Nível do óleo e compra no crédito.
reset role;
create function t.fin(p text) returns jsonb language sql as $$
  select x -> 'finance' from jsonb_array_elements(public.car_list_events(t.id('car'))) x where x ->> 'id' = p $$;
create function t.bill(p_month date) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.month_overview(null, p_month) -> 'entries') x where x ->> 'kind' = 'card' $$;
grant execute on all functions in schema t to public;
grant execute on function app.today_br(), app.month_of(date), app.add_months(date, int) to authenticated;
select t.as_user(t.id('cris'));
select t.put('m0', app.month_of(app.today_br())::text);
select t.put('m1', app.add_months(app.month_of(app.today_br()), 1)::text);
select t.put('m2', app.add_months(app.month_of(app.today_br()), 2)::text);

select t.put('oil', '10000000-0000-0000-0000-000000000020');
select t.fails('óleo pede o nível', format('select t.ev(%L, %L)', t.get('oil'), jsonb_build_object('kind', 'oil', 'date', t.day(0), 'km', 252700)), '%como estava o nível%');
select t.fails('e a km', format('select t.ev(%L, %L)', t.get('oil'), jsonb_build_object('kind', 'oil', 'date', t.day(0), 'oil_level', 'min')), '%quilometragem%');
select t.ev(t.get('oil'), jsonb_build_object('kind', 'oil', 'date', t.day(0), 'km', 252700, 'oil_level', 'min', 'oil_added_ml', 500, 'oil_full', true));
select t.eq('guarda o que completou', (select x ->> 'oil_added_ml' from jsonb_array_elements(public.car_list_events(t.id('car'))) x where x ->> 'id' = t.get('oil')), '500');
select t.ev(t.get('oil'), jsonb_build_object('kind', 'oil', 'date', t.day(0), 'km', 252700, 'oil_level', 'min', 'oil_full', true));
select t.eq('sem completar, não ficou cheio', (select x ->> 'oil_full' from jsonb_array_elements(public.car_list_events(t.id('car'))) x where x ->> 'id' = t.get('oil')), 'false');

select t.put('card', public.save_card('{"name":"Roxinho","due_day":7,"closing_day":25}' || jsonb_build_object('owner_id', t.id('cris'), 'recurring', true, 'category', 'Cartão'), t.get('m0')::date)::text);
select t.put('card', (select series_id from public.entries where id = t.id('card'))::text);
select t.eq('cartão disponível no app do carro', public.car_home() -> 'cards' -> 0 ->> 'id', t.get('card'));
select t.put('buy', '10000000-0000-0000-0000-000000000021');
create function pg_temp.buy(p_total int, p_count int, p_mode text) returns uuid language sql as $$
  select t.ev(t.get('buy'), jsonb_build_object('kind', 'expense', 'category', 'Acessórios', 'date', t.day(0), 'total_cents', p_total,
    'payment', case p_mode when 'card' then 'card' else 'cash' end,
    'finance', jsonb_build_object('mode', p_mode, 'card', t.get('card'), 'installments', p_count, 'first_month', t.get('m1')))) $$;
select pg_temp.buy(20001, 2, 'card');
select t.eq('1ª parcela na fatura certa', t.bill(t.get('m1')::date) -> 'items' -> 0 ->> 'cents', '10001');
select t.eq('2ª no mês seguinte', t.bill(t.get('m2')::date) -> 'items' -> 0 ->> 'cents', '10000');
select t.eq('com nome e categoria', (t.bill(t.get('m1')::date) -> 'items' -> 0) - array['id','cents','number','installments','total_cents','remaining_cents','last_month','started_before','first_month','bought_on','paid','group_id','shares'], '{"name":"Corsa: acessórios","category":"Transporte"}'::jsonb);
select t.eq('sem gasto avulso junto', (select count(*) from jsonb_array_elements(public.month_overview(null, app.today_br()) -> 'entries') x where x ->> 'name' = 'Corsa: acessórios'), 0::bigint);
select pg_temp.buy(30000, 1, 'card');
select t.eq('editar muda a mesma compra', jsonb_array_length(t.bill(t.get('m1')::date) -> 'items'), 1);
select t.eq('com o valor novo', t.bill(t.get('m1')::date) -> 'items' -> 0 ->> 'cents', '30000');
select t.eq('o app sabe onde está', t.fin(t.get('buy')), jsonb_build_object('mode', 'card', 'card', t.get('card'), 'installments', 1, 'first_month', t.get('m1')));
-- Dividida lá no Nossas Contas, continua dividida depois de editar aqui.
select t.put('dois', public.create_group('Dois', 'none')::text);
select public.save_card_purchase(t.id('card'), (t.bill(t.get('m1')::date) -> 'items' -> 0) || jsonb_build_object('amount_cents', 30000, 'bought_on', t.day(0),
  'group_id', t.id('dois'), 'shares', jsonb_build_array(jsonb_build_object('user_id', t.id('cris'), 'basis_points', 10000))), t.get('m1')::date);
select pg_temp.buy(31000, 1, 'card');
select t.eq('valor muda, divisão fica', t.bill(t.get('m1')::date) -> 'items' -> 0 ->> 'group_id' || ' ' || (t.bill(t.get('m1')::date) -> 'items' -> 0 ->> 'cents'), t.get('dois') || ' 31000');
select pg_temp.buy(30000, 1, 'mine');
select t.eq('virou Pix: sai da fatura', jsonb_array_length(t.bill(t.get('m1')::date) -> 'items'), 0);
select t.eq('e entra como gasto', t.entry(public.month_overview(null, app.today_br()), 'Corsa: acessórios') ->> 'amount_cents', '30000');
select pg_temp.buy(30000, 1, 'card');
select t.eq('voltou ao cartão: gasto sai', t.entry(public.month_overview(null, app.today_br()), 'Corsa: acessórios'), null::jsonb);
select t.as_user(t.id('intruso'));
select t.put('alheio', public.car_save('{"name":"Gol","initial_km":10}')::text);
select t.fails('ninguém lança no cartão dos outros', format('select public.car_save_event(%L)', jsonb_build_object('id', gen_random_uuid(), 'car_id', t.id('alheio'),
  'kind', 'expense', 'date', t.day(0), 'total_cents', 100, 'payment', 'card',
  'finance', jsonb_build_object('mode', 'card', 'card', t.get('card'), 'first_month', t.get('m1')))), '%não encontrado%');
select t.eq('nem vê o cartão', public.car_home() -> 'cards', '[]'::jsonb);
select t.as_user(t.id('cris'));
select public.car_delete_event(t.id('buy'));
select t.eq('apagar o registro tira a compra', jsonb_array_length(t.bill(t.get('m1')::date) -> 'items'), 0);
