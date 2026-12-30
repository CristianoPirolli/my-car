-- Avisos: uma vez por situação, só para quem ligou.
reset role;
select t.put('key', cron_key) from app.car_secrets;
select t.eq('sem aparelho, nada é gasto', public.car_claim_reminders(t.get('key')), '[]'::jsonb);
select t.as_user(t.id('cris'));
select public.car_save_push('https://web.push.apple.com/x', 'p', 'a');
select t.as_user(t.id('intruso'));
select public.car_save_push('https://web.push.apple.com/y', 'p', 'a');
reset role;
select t.fails('chave errada', 'select public.car_claim_reminders(''x'')', '%Chave inválida%');
select t.put('out', public.car_claim_reminders(t.get('key'))::text);
select t.eq('um aviso, do carro do Cris', jsonb_array_length(t.get('out')::jsonb), 1);
select t.eq('só no aparelho dele', t.get('out')::jsonb -> 0 -> 'subscriptions' -> 0 ->> 'endpoint', 'https://web.push.apple.com/x');
select t.eq('vencidos primeiro', t.get('out')::jsonb -> 0 -> 'due' -> 0 ->> 'name', 'Óleo do motor e filtro');
select t.eq('não repete', public.car_claim_reminders(t.get('key')), '[]'::jsonb);
select t.eq('chaves: guarda a primeira', public.car_push_keys(t.get('key'), 'A', 'B') ->> 'public', 'A');
select t.eq('e não troca depois', public.car_push_keys(t.get('key'), 'C', 'D') ->> 'public', 'A');
select t.eq('sem a chave interna, nada', public.car_push_keys('x', 'C', 'D'), null::jsonb);
select t.eq('agendado para as 8h07', (select schedule from cron.job), '7 11 * * *');
