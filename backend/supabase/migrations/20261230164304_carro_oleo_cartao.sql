-- App do carro: nível do óleo, compra no cartão e avisos que tentam de novo.

---------------------------------------------------------------------
-- Tabelas
---------------------------------------------------------------------

alter table public.car_events
  -- O gasto no crédito vira uma compra na fatura do Nossas Contas.
  add column purchase_id uuid references public.card_purchases on delete set null,
  -- Verificação da vareta: como estava, quanto foi completado e se ficou no máximo.
  add column oil_level text check (oil_level in ('max', 'mid', 'min', 'below')),
  add column oil_added_ml int check (oil_added_ml between 0 and 20000),
  add column oil_full boolean;
create index car_events_purchase on public.car_events (purchase_id) where purchase_id is not null;

alter table public.car_events drop constraint car_events_kind_check;
alter table public.car_events
  add constraint car_events_kind_check check (kind in ('fuel', 'service', 'expense', 'km', 'oil')),
  add constraint car_events_oil_check check (case when kind = 'oil'
    then km is not null and oil_level is not null and oil_added_ml is not null and oil_full is not null
    else oil_level is null and oil_added_ml is null and oil_full is null end);

-- Carros com aviso separado para envio e ainda não confirmado.
create table app.car_reminder_pending (
  car_id uuid primary key references public.cars on delete cascade
);
alter table app.car_reminder_pending enable row level security;
revoke all on app.car_reminder_pending from public, anon, authenticated, service_role;

---------------------------------------------------------------------
-- Compra no cartão
---------------------------------------------------------------------

-- Mês em que o cartão e a compra existem ao mesmo tempo, para as funções de lá.
-- Vazio quando a compra sumiu ou a pessoa não pode mais mexer no cartão.
create function app.car_purchase_month(p_purchase uuid) returns date
language sql stable security definer set search_path = ''
as $$
  select max(greatest(p.start_month, e.start_month))
  from public.card_purchases p join public.entries e on e.series_id = p.card_series and e.kind = 'card'
  where p.id = p_purchase and app.can_edit_entry(e.owner_id, e.group_id)
    and app.is_active(e.start_month, e.end_month, greatest(p.start_month, e.start_month))
    and app.is_active(p.start_month, p.end_month, greatest(p.start_month, e.start_month))
$$;

-- p_finance: { mode: 'card', card, first_month, installments }
create function app.car_sync_purchase(p_event public.car_events, p_finance jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_card uuid := nullif(p_finance ->> 'card', '')::uuid;
  v_first date := app.month_of(nullif(p_finance ->> 'first_month', '')::date);
  v_count int := coalesce((p_finance ->> 'installments')::int, 1);
  v_old public.card_purchases;
  v_old_month date := app.car_purchase_month(p_event.purchase_id);
  v_from date;
  v_group uuid;
begin
  select * into v_old from public.card_purchases where id = p_event.purchase_id;
  if p_finance ->> 'mode' is distinct from 'card' or p_event.payment <> 'card' or p_event.total_cents = 0 then
    if v_old_month is not null then perform public.delete_purchase(v_old.id, v_old_month); end if;
    return null;
  end if;
  if v_card is null or v_first is null then raise exception 'Escolha o cartão.'; end if;
  if v_old.id is not null and v_old.card_series <> v_card then
    if v_old_month is not null then perform public.delete_purchase(v_old.id, v_old_month); end if;
    v_old := null;
  end if;

  select min(e.start_month), (array_agg(e.group_id))[1] into v_from, v_group
  from public.entries e where e.series_id = v_card and e.kind = 'card';
  return public.save_purchase(v_card, jsonb_build_object(
    'id', v_old.id,
    'name', left((select c.name from public.cars c where c.id = p_event.car_id) || ': ' || lower(p_event.category), 60),
    'category', coalesce(v_old.category, (
      select c.name from public.categories c where lower(c.name) = 'transporte'
        and case when v_group is null then c.owner_id = auth.uid() else c.group_id = v_group end), 'Outros'),
    'amount_cents', p_event.total_cents, 'amount_is', 'total', 'installments', v_count,
    'bought_on', p_event.date, 'first_month', v_first),
    coalesce(v_old_month, greatest(v_first, v_from)));
end $$;

---------------------------------------------------------------------
-- Registros: óleo e cartão
---------------------------------------------------------------------

-- O id vem do aparelho: reenviar o mesmo registro não cria outro.
create or replace function public.car_save_event(p_event jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app.require_login();
  v_old public.car_events;
  v public.car_events;
  v_clash public.car_events;
  v_tasks uuid[];
begin
  v.id := (p_event ->> 'id')::uuid;
  if v.id is null then raise exception 'Registro sem identificação.'; end if;
  select * into v_old from public.car_events where id = v.id for update;
  v.car_id := coalesce(v_old.car_id, (p_event ->> 'car_id')::uuid);
  perform app.require_car(v.car_id);
  if v_old.id is not null and v_old.created_by is distinct from v_me then
    raise exception 'Só quem fez o registro pode mudar.' using errcode = '42501';
  end if;

  v.created_by := v_me;
  v.kind := coalesce(v_old.kind, p_event ->> 'kind');
  v.date := (p_event ->> 'date')::date;
  v.km := (p_event ->> 'km')::int;
  v.total_cents := coalesce((p_event ->> 'total_cents')::bigint, 0);
  v.payment := coalesce(p_event ->> 'payment', 'cash');
  v.category := case v.kind when 'fuel' then 'Combustível' when 'service' then 'Manutenção' when 'km' then 'Hodômetro'
    when 'oil' then 'Óleo para completar'
    else coalesce(nullif(app.short_text(p_event ->> 'category', 30), ''), 'Outros') end;
  v.place := app.short_text(p_event ->> 'place', 60);
  v.lat := (p_event ->> 'lat')::double precision;
  v.lng := (p_event ->> 'lng')::double precision;
  v.note := app.short_text(p_event ->> 'note', 500);
  v.photo_path := nullif(p_event ->> 'photo_path', '');
  v.missed := coalesce((p_event ->> 'missed')::boolean, false);
  v.entry_id := v_old.entry_id;
  v.purchase_id := v_old.purchase_id;
  if v.kind = 'fuel' then
    v.fuel := coalesce(p_event ->> 'fuel', 'gasoline');
    v.milliliters := (p_event ->> 'milliliters')::int;
    v.full_tank := coalesce((p_event ->> 'full_tank')::boolean, true);
    if coalesce(v.milliliters, 0) <= 0 then raise exception 'Informe os litros.'; end if;
  elsif v.kind = 'oil' then
    v.oil_level := p_event ->> 'oil_level';
    v.oil_added_ml := coalesce((p_event ->> 'oil_added_ml')::int, 0);
    if v.oil_level is null then raise exception 'Informe como estava o nível.'; end if;
    -- Na marca de máximo sem completar também conta como cheio.
    v.oil_full := v.oil_level = 'max' or (v.oil_added_ml > 0 and coalesce((p_event ->> 'oil_full')::boolean, false));
  end if;

  if v.date is null then raise exception 'Informe a data.'; end if;
  if v.date > app.today_br() + 1 then raise exception 'A data está no futuro.'; end if;
  if v.kind in ('fuel', 'km', 'oil') and v.km is null then raise exception 'Informe a quilometragem.'; end if;
  if v.photo_path is not null and v.photo_path not like v.car_id || '/%' then raise exception 'Foto inválida.'; end if;

  if v.km is not null then
    select * into v_clash from public.car_events e
    where e.car_id = v.car_id and e.id <> v.id and e.km is not null
      and ((e.date < v.date and e.km > v.km) or (e.date > v.date and e.km < v.km))
    order by abs(e.date - v.date) limit 1;
    if found then
      raise exception 'Em % o hodômetro marcava % km. Confira a quilometragem ou a data.',
        to_char(v_clash.date, 'DD/MM/YYYY'), replace(to_char(v_clash.km, 'FM9,999,999'), ',', '.');
    end if;
  end if;

  select coalesce(array_agg(distinct x::uuid), '{}') into v_tasks
  from jsonb_array_elements_text(case when v.kind = 'service' and jsonb_typeof(p_event -> 'tasks') = 'array'
    then p_event -> 'tasks' else '[]' end) x;
  if cardinality(v_tasks) > 0 and v.km is null then
    raise exception 'Informe a quilometragem, para calcular a próxima vez.';
  end if;
  if (select count(*) from public.car_tasks t where t.car_id = v.car_id and t.kind = 'maintenance' and t.id = any (v_tasks))
     <> cardinality(v_tasks) then
    raise exception 'Um dos itens não é deste carro.';
  end if;

  if v_old.id is null then
    v.created_at := now();
    insert into public.car_events select v.*;
  else
    update public.car_events set date = v.date, km = v.km, total_cents = v.total_cents, category = v.category,
      place = v.place, lat = v.lat, lng = v.lng, note = v.note, fuel = v.fuel, milliliters = v.milliliters,
      full_tank = v.full_tank, missed = v.missed, payment = v.payment, photo_path = v.photo_path,
      oil_level = v.oil_level, oil_added_ml = v.oil_added_ml, oil_full = v.oil_full
    where id = v.id;
    delete from public.car_event_tasks where event_id = v.id;
  end if;
  insert into public.car_event_tasks (event_id, task_id) select v.id, unnest(v_tasks);

  -- Em dois passos: apagar o gasto ou a compra também mexe nesta linha.
  -- No crédito, o gasto avulso sai; fora dele, a compra do cartão sai.
  v.entry_id := app.car_sync_entry(v, p_event -> 'finance');
  v.purchase_id := app.car_sync_purchase(v, p_event -> 'finance');
  update public.car_events set entry_id = v.entry_id, purchase_id = v.purchase_id where id = v.id;
  return v.id;
end $$;

-- Devolve o caminho da foto, para o app apagar o arquivo.
create or replace function public.car_delete_event(p_id uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare v public.car_events; v_me uuid := app.require_login();
begin
  select * into v from public.car_events where id = p_id for update;
  perform app.require_car(v.car_id);
  if v.created_by is distinct from v_me
     and not exists (select 1 from public.cars c where c.id = v.car_id and c.owner_id = v_me) then
    raise exception 'Só quem fez o registro ou o dono do carro pode apagar.' using errcode = '42501';
  end if;
  -- O gasto só sai do Nossas Contas pela mão de quem o lançou.
  if v.created_by = v_me then
    perform app.car_sync_entry(v, '{"mode":"none"}');
    perform app.car_sync_purchase(v, '{"mode":"none"}');
  end if;
  delete from public.car_events where id = p_id;
  return v.photo_path;
end $$;

create or replace function public.car_list_events(p_car uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.require_car(p_car);
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.date desc, x.km desc nulls last, x.created_at desc) from (
      select e.id, e.kind, e.date, e.km, e.total_cents, e.category, e.place, e.lat, e.lng, e.note, e.fuel,
        e.milliliters, e.full_tank, e.missed, e.payment, e.photo_path, e.created_at,
        e.oil_level, e.oil_added_ml, e.oil_full,
        e.created_by = auth.uid() as mine,
        (select p.name from public.profiles p where p.id = e.created_by) as author,
        coalesce((select jsonb_agg(et.task_id) from public.car_event_tasks et where et.event_id = e.id), '[]') as tasks,
        -- O destino do gasto é assunto de quem registrou.
        case when e.created_by is distinct from auth.uid() then jsonb_build_object('mode', 'none')
             when c.id is not null then jsonb_build_object('mode', 'card', 'card', c.card_series,
               'installments', coalesce(c.installments, 1), 'first_month', app.add_months(c.start_month, 1 - c.first_number))
             when n.id is null then jsonb_build_object('mode', 'none')
             when n.group_id is null then jsonb_build_object('mode', 'mine')
             else jsonb_build_object('mode', 'group', 'group_id', n.group_id) end as finance
      from public.car_events e
      left join public.entries n on n.id = e.entry_id
      left join public.card_purchases c on c.id = e.purchase_id
      where e.car_id = p_car) x), '[]');
end $$;

-- Tudo o que a tela inicial precisa, numa chamada só. Agora com os cartões.
create or replace function public.car_home() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_me uuid := app.require_login(); v_day date := app.today_br();
begin
  return jsonb_build_object(
    'me', (select jsonb_build_object('id', p.id, 'name', p.name) from public.profiles p where p.id = v_me),
    'push_key', (select push_public from app.car_secrets),
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name,
        'people', (select count(*) from public.group_members m where m.group_id = g.id)) order by g.created_at)
      from public.groups g where app.is_member(g.id)), '[]'),
    'cards', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.series_id, 'name', e.name, 'due_day', e.due_day,
        'closing_day', e.closing_day) order by e.created_at)
      from public.entries e
      where e.kind = 'card' and app.is_active(e.start_month, e.end_month, app.month_of(v_day))
        and case when e.group_id is null then e.owner_id = v_me else app.is_member(e.group_id) end), '[]'),
    'cars', coalesce((
      select jsonb_agg(to_jsonb(c) - 'created_at' || jsonb_build_object(
        'mine', c.owner_id = v_me,
        'owner', (select p.name from public.profiles p where p.id = c.owner_id),
        'odometer', (select to_jsonb(o) from app.car_odometer(c.id, v_day) o),
        'tasks', coalesce((
          select jsonb_agg(to_jsonb(s) - 'notified' order by s.position, s.name)
          from app.car_task_status(c.id, v_day) s), '[]')) order by c.created_at)
      from public.cars c where app.can_access_car(c.id)), '[]'));
end $$;

---------------------------------------------------------------------
-- Avisos: só conta como avisado o que chegou
---------------------------------------------------------------------

-- De manhã separa o que há de novo. Com p_retry, só o que ainda não foi confirmado.
create function public.car_due_reminders(p_key text, p_retry boolean) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_day date := app.today_br(); v_car record; v_subs jsonb; v_due jsonb; v_out jsonb := '[]';
begin
  if p_key is distinct from (select cron_key from app.car_secrets) then
    raise exception 'Chave inválida.' using errcode = '42501';
  end if;
  for v_car in select c.* from public.cars c
    where not p_retry or exists (select 1 from app.car_reminder_pending p where p.car_id = c.id)
  loop
    select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) into v_subs
    from public.car_push_subscriptions s
    where s.user_id = v_car.owner_id
       or (exists (select 1 from public.group_members o where o.group_id = v_car.group_id and o.user_id = v_car.owner_id)
           and exists (select 1 from public.group_members m where m.group_id = v_car.group_id and m.user_id = s.user_id));

    select jsonb_agg(to_jsonb(d) order by d.status, d.critical desc, d.name) into v_due from (
      select s.id, s.name, s.status, s.km_left, s.days_left, s.critical, s.notified,
             concat_ws(':', s.status, s.next_km, s.next_date,
               case when s.status = 'late' then to_char(v_day, 'YYYY-MM') end) as mark
      from app.car_task_status(v_car.id, v_day) s where s.status in ('late', 'soon')
    ) d where d.notified is distinct from d.mark;

    if v_subs is null or v_due is null then
      delete from app.car_reminder_pending where car_id = v_car.id;
      continue;
    end if;
    insert into app.car_reminder_pending values (v_car.id) on conflict do nothing;
    v_out := v_out || jsonb_build_object('car_id', v_car.id, 'car', v_car.name, 'due', v_due, 'subscriptions', v_subs);
  end loop;
  return v_out;
end $$;

-- Chamada depois do envio, com os itens que chegaram a pelo menos um aparelho.
create function public.car_confirm_reminder(p_key text, p_car uuid, p_due jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_key is distinct from (select cron_key from app.car_secrets) then
    raise exception 'Chave inválida.' using errcode = '42501';
  end if;
  update public.car_tasks t set notified = d ->> 'mark'
  from jsonb_array_elements(p_due) d where t.id = (d ->> 'id')::uuid and t.car_id = p_car;
  delete from app.car_reminder_pending where car_id = p_car;
end $$;

drop function app.car_call_reminders();
create function app.car_call_reminders(p_retry boolean default false) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_retry and not exists (select 1 from app.car_reminder_pending) then return; end if;
  perform net.http_post(
    url := 'https://ugamlvxgbngyrqrofbnq.supabase.co/functions/v1/car-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-car-key', (select cron_key from app.car_secrets)),
    body := jsonb_build_object('retry', p_retry),
    timeout_milliseconds := 30000);
end $$;
-- 10h07, 12h07, 15h07 e 18h07 em Brasília, só se o aviso da manhã não chegou.
select cron.schedule('car-reminders-retry', '7 13,15,18,21 * * *', 'select app.car_call_reminders(true)');

---------------------------------------------------------------------
-- Acesso
---------------------------------------------------------------------

revoke all on function
  app.car_purchase_month(uuid), app.car_sync_purchase(public.car_events, jsonb), app.car_call_reminders(boolean),
  public.car_due_reminders(text, boolean), public.car_confirm_reminder(text, uuid, jsonb)
from public, anon, authenticated;
grant execute on function public.car_due_reminders(text, boolean), public.car_confirm_reminder(text, uuid, jsonb) to service_role;
