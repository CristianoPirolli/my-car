-- App do carro: avisos de vencimento.
-- Todo dia de manhã, o agendador chama a função car-reminders, que pergunta
-- aqui o que avisar e envia para os aparelhos.

create function public.car_save_push(p_endpoint text, p_p256dh text, p_auth text) returns void
language sql security definer set search_path = ''
as $$
  insert into public.car_push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, app.require_login(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth
$$;

create function public.car_remove_push(p_endpoint text) returns void
language sql security definer set search_path = ''
as $$
  delete from public.car_push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- Guarda o par de chaves na primeira vez e devolve sempre o que está valendo.
create function public.car_push_keys(p_key text, p_public text, p_private text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if p_key is distinct from (select cron_key from app.car_secrets) then return null; end if;
  update app.car_secrets set push_public = p_public, push_private = p_private
  where push_public is null and p_public is not null and p_private is not null;
  return (select jsonb_build_object('public', push_public, 'private', push_private)
          from app.car_secrets where push_public is not null);
end $$;

-- Um aviso por carro, com tudo o que mudou de situação. Cada item avisa quando
-- está chegando, quando vence e, se continuar vencido, uma vez por mês.
create function public.car_claim_reminders(p_key text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_day date := app.today_br(); v_car record; v_subs jsonb; v_due jsonb; v_out jsonb := '[]';
begin
  if p_key is distinct from (select cron_key from app.car_secrets) then
    raise exception 'Chave inválida.' using errcode = '42501';
  end if;
  for v_car in select * from public.cars loop
    select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) into v_subs
    from public.car_push_subscriptions s
    where s.user_id = v_car.owner_id
       or (exists (select 1 from public.group_members o where o.group_id = v_car.group_id and o.user_id = v_car.owner_id)
           and exists (select 1 from public.group_members m where m.group_id = v_car.group_id and m.user_id = s.user_id));
    continue when v_subs is null;

    with due as (
      select s.id, s.name, s.status, s.km_left, s.days_left, s.critical,
             concat_ws(':', s.status, s.next_km, s.next_date,
               case when s.status = 'late' then to_char(v_day, 'YYYY-MM') end) as mark
      from app.car_task_status(v_car.id, v_day) s where s.status in ('late', 'soon')
    ), claimed as (
      update public.car_tasks t set notified = d.mark from due d
      where t.id = d.id and t.notified is distinct from d.mark
      returning d.name, d.status, d.km_left, d.days_left, d.critical
    )
    select jsonb_agg(to_jsonb(c) order by c.status, c.critical desc, c.name) into v_due from claimed c;
    continue when v_due is null;
    v_out := v_out || jsonb_build_object('car_id', v_car.id, 'car', v_car.name, 'due', v_due, 'subscriptions', v_subs);
  end loop;
  return v_out;
end $$;

create function app.car_call_reminders() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform net.http_post(
    url := 'https://ugamlvxgbngyrqrofbnq.supabase.co/functions/v1/car-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-car-key', (select cron_key from app.car_secrets)),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end $$;

-- Nos testes locais, as extensões não existem e o arquivo de testes imita o agendador.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
  end if;
end $$;
-- 11h07 em UTC, 8h07 em Brasília.
select cron.schedule('car-reminders', '7 11 * * *', 'select app.car_call_reminders()');
