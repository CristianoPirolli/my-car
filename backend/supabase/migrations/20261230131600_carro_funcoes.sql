-- App do carro: regras e funções chamadas pelo app.

create function app.today_br() returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- O dono, ou quem está no grupo do carro enquanto o dono também estiver.
create function app.can_access_car(p_car uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.cars c where c.id = p_car and (
      c.owner_id = auth.uid()
      or (app.is_member(c.group_id) and exists (
        select 1 from public.group_members m where m.group_id = c.group_id and m.user_id = c.owner_id)))
  )
$$;

create function app.require_car(p_car uuid) returns void
language plpgsql stable set search_path = ''
as $$
begin
  perform app.require_login();
  if p_car is null or not app.can_access_car(p_car) then
    raise exception 'Carro não encontrado.' using errcode = '42501';
  end if;
end $$;

create function app.short_text(p_text text, p_max int) returns text
language sql immutable set search_path = ''
as $$ select left(btrim(coalesce(p_text, '')), p_max) $$;

---------------------------------------------------------------------
-- Quilometragem estimada e situação de cada cuidado
---------------------------------------------------------------------

-- km_now: última leitura mais o que o carro costuma rodar, ou o que o GPS somou
-- desde então, o que for maior. A projeção para em 90 dias sem leitura.
create function app.car_odometer(p_car uuid, p_day date)
returns table (km_now int, read_km int, read_date date, km_per_day numeric, estimated boolean)
language sql stable security definer set search_path = ''
as $$
  with car as (select * from public.cars where id = p_car),
  last_read as (
    select e.km, e.date, e.created_at from public.car_events e
    where e.car_id = p_car and e.km is not null
    order by e.date desc, e.km desc limit 1
  ),
  base as (
    select coalesce(l.km, c.initial_km) as km, coalesce(l.date, c.initial_date) as day,
           case when l.created_at is null then c.created_at
                when (l.created_at at time zone 'America/Sao_Paulo')::date = l.date then l.created_at
                else (l.date + 1)::timestamp at time zone 'America/Sao_Paulo' end as since
    from car c left join last_read l on true
  ),
  first_read as (
    select e.km, e.date from public.car_events e, last_read l
    where e.car_id = p_car and e.km is not null and e.date between l.date - 180 and l.date - 14
    order by e.date, e.km limit 1
  ),
  pace as (
    select round((l.km - f.km)::numeric / (l.date - f.date), 1) as rate
    from last_read l, first_read f
  ),
  gps as (
    select coalesce(sum(t.meters), 0) / 1000 as km from public.car_trips t, base b
    where t.car_id = p_car and t.started_at >= b.since
  )
  select v.km, b.km, b.day, p.rate, v.km <> b.km
  from base b left join pace p on true cross join gps g
  cross join lateral (select b.km + greatest(g.km,
    round(coalesce(p.rate, 0) * least(90, greatest(0, p_day - b.day))))::int as km) v
$$;

create function app.car_task_status(p_car uuid, p_day date)
returns table (id uuid, kind text, name text, every_km int, every_months smallint, due_date date,
  critical boolean, hint text, notified text, last_km int, last_date date, next_km int, next_date date,
  km_left int, days_left int, expected_days int, progress numeric, status text, "position" smallint)
language sql stable security definer set search_path = ''
as $$
  with done as (
    select t.*, greatest(t.last_km, d.km) as l_km, greatest(t.last_date, d.date) as l_date
    from public.car_tasks t
    left join lateral (
      select max(e.km) as km, max(e.date) as date
      from public.car_event_tasks et join public.car_events e on e.id = et.event_id
      where et.task_id = t.id) d on true
    where t.car_id = p_car
  ),
  next as (
    select d.*, o.km_now, o.km_per_day, d.l_km + d.every_km as n_km,
           case when d.kind = 'document' then d.due_date
                else (d.l_date + make_interval(months => d.every_months))::date end as n_date
    from done d cross join app.car_odometer(p_car, p_day) o
  ),
  gap as (select n.*, n.n_km - n.km_now as k_left, n.n_date - p_day as d_left from next n)
  select g.id, g.kind, g.name, g.every_km, g.every_months, g.due_date, g.critical, g.hint, g.notified,
    g.l_km, g.l_date, g.n_km, g.n_date, g.k_left, g.d_left,
    case when g.k_left > 0 and g.km_per_day > 0 then least(9999, ceil(g.k_left / g.km_per_day))::int end,
    greatest(0, least(1, greatest(
      1 - g.k_left::numeric / g.every_km,
      1 - g.d_left::numeric / nullif(g.every_months * 30.4, 0)))),
    case
      when g.k_left is null and g.d_left is null then 'unknown'
      when g.k_left <= 0 or g.d_left < 0 then 'late'
      when g.k_left <= least(1000, greatest(200, g.every_km / 10)) then 'soon'
      when g.d_left <= case when g.kind = 'document' then 30 else least(15, g.every_months * 6) end then 'soon'
      else 'ok' end,
    g.position
  from gap g
$$;

---------------------------------------------------------------------
-- Carros
---------------------------------------------------------------------

-- Prazos de partida. São sugestões gerais: o manual do carro vale mais.
create function app.seed_car_tasks(p_car uuid) returns void
language sql set search_path = ''
as $$
  insert into public.car_tasks (car_id, kind, name, every_km, every_months, critical, hint, position) values
    (p_car, 'maintenance', 'Óleo do motor e filtro', 5000, 6, true, 'Confira o nível toda semana, com o motor frio.', 1),
    (p_car, 'maintenance', 'Correia dentada e tensor', 50000, 48, true, 'Se arrebentar, o carro para na hora e o motor pode ser danificado. Sem data da última troca, peça para um mecânico olhar.', 2),
    (p_car, 'maintenance', 'Freios: pastilhas e lonas', 10000, 12, true, 'Chiado, pedal baixo ou carro puxando para um lado pedem revisão antes do prazo.', 3),
    (p_car, 'maintenance', 'Fluido de freio', null, 24, true, 'O fluido absorve umidade com o tempo, mesmo com o carro parado.', 4),
    (p_car, 'maintenance', 'Líquido de arrefecimento', 30000, 24, true, 'Nunca abra o reservatório com o motor quente.', 5),
    (p_car, 'maintenance', 'Troca dos pneus', 40000, 60, true, 'Sulco abaixo de 1,6 mm: troque já, seja qual for o prazo.', 6),
    (p_car, 'maintenance', 'Calibragem dos pneus', null, 1, false, 'Calibre com os pneus frios e lembre do estepe.', 7),
    (p_car, 'maintenance', 'Rodízio dos pneus', 10000, 12, false, '', 8),
    (p_car, 'maintenance', 'Alinhamento e balanceamento', 10000, 12, false, 'Volante tremendo ou carro puxando para o lado pedem antes.', 9),
    (p_car, 'maintenance', 'Filtro de ar', 10000, 12, false, 'Em estrada de terra, troque antes.', 10),
    (p_car, 'maintenance', 'Filtro de combustível', 10000, 12, false, '', 11),
    (p_car, 'maintenance', 'Velas e cabos', 20000, 24, false, '', 12),
    (p_car, 'maintenance', 'Bateria', null, 36, false, 'Partida lenta de manhã é o primeiro sinal.', 13),
    (p_car, 'document', 'Licenciamento', null, 12, false, 'O calendário do Detran do seu estado define a data.', 20),
    (p_car, 'document', 'Seguro', null, 12, false, '', 21),
    (p_car, 'document', 'CNH', null, null, false, 'A validade está no documento.', 22)
$$;

create function public.car_save(p_car jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := app.require_login();
  v_id uuid := nullif(p_car ->> 'id', '')::uuid;
  v_group uuid := nullif(p_car ->> 'group_id', '')::uuid;
  v_name text := app.valid_name(p_car ->> 'name', 40);
begin
  if v_group is not null then perform app.require_member(v_group); end if;
  if coalesce((p_car ->> 'initial_km')::int, -1) < 0 then raise exception 'Informe a quilometragem.'; end if;
  if v_id is null then
    if (select count(*) from public.cars where owner_id = v_me) >= 10 then
      raise exception 'Você já tem 10 carros, que é o limite.';
    end if;
    insert into public.cars (owner_id, name, initial_km, initial_date)
    values (v_me, v_name, (p_car ->> 'initial_km')::int, app.today_br()) returning id into v_id;
    perform app.seed_car_tasks(v_id);
  elsif not exists (select 1 from public.cars where id = v_id and owner_id = v_me) then
    raise exception 'Só o dono muda os dados do carro.' using errcode = '42501';
  end if;
  update public.cars set
    name = v_name,
    group_id = v_group,
    model = app.short_text(p_car ->> 'model', 60),
    year = (p_car ->> 'year')::smallint,
    fuel = coalesce(p_car ->> 'fuel', 'gasoline'),
    tank_liters = (p_car ->> 'tank_liters')::numeric,
    city_kml = (p_car ->> 'city_kml')::numeric,
    road_kml = (p_car ->> 'road_kml')::numeric,
    initial_date = case when initial_km <> (p_car ->> 'initial_km')::int then app.today_br() else initial_date end,
    initial_km = (p_car ->> 'initial_km')::int
  where id = v_id;
  return v_id;
end $$;

-- Apaga o carro e os registros. Os gastos já lançados no Nossas Contas ficam lá.
create function public.car_delete(p_car uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.cars where id = p_car and owner_id = app.require_login();
  if not found then raise exception 'Só o dono apaga o carro.' using errcode = '42501'; end if;
end $$;

create function public.car_set_parked(p_car uuid, p_lat double precision, p_lng double precision, p_note text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform app.require_car(p_car);
  update public.cars set parked_lat = p_lat, parked_lng = p_lng,
    parked_note = nullif(app.short_text(p_note, 120), ''),
    parked_at = case when p_lat is not null then now() end
  where id = p_car;
end $$;

-- Tudo o que a tela inicial precisa, numa chamada só.
create function public.car_home() returns jsonb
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
-- Cuidados e documentos
---------------------------------------------------------------------

create function public.car_save_task(p_task jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := nullif(p_task ->> 'id', '')::uuid;
  v_car uuid := (p_task ->> 'car_id')::uuid;
  v_kind text := coalesce(p_task ->> 'kind', 'maintenance');
begin
  if v_id is not null then select car_id, kind into v_car, v_kind from public.car_tasks where id = v_id; end if;
  perform app.require_car(v_car);
  if v_kind = 'maintenance' and p_task ->> 'every_km' is null and p_task ->> 'every_months' is null then
    raise exception 'Informe de quantos em quantos km ou meses.';
  end if;
  if v_id is null then
    if (select count(*) from public.car_tasks where car_id = v_car) >= 60 then
      raise exception 'O limite é de 60 itens por carro.';
    end if;
    insert into public.car_tasks (car_id, kind, name, every_km, every_months)
    values (v_car, v_kind, app.valid_name(p_task ->> 'name', 60),
            (p_task ->> 'every_km')::int, (p_task ->> 'every_months')::smallint)
    returning id into v_id;
  end if;
  update public.car_tasks set
    name = app.valid_name(p_task ->> 'name', 60),
    every_km = (p_task ->> 'every_km')::int,
    every_months = (p_task ->> 'every_months')::smallint,
    due_date = case when v_kind = 'document' then (p_task ->> 'due_date')::date end,
    last_km = (p_task ->> 'last_km')::int,
    last_date = (p_task ->> 'last_date')::date
  where id = v_id;
  return v_id;
end $$;

create function public.car_delete_task(p_task uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.require_car((select car_id from public.car_tasks where id = p_task));
  delete from public.car_tasks where id = p_task;
end $$;

---------------------------------------------------------------------
-- Registros e ligação com o Nossas Contas
---------------------------------------------------------------------

-- Cria, atualiza ou apaga o gasto correspondente. Devolve o id dele.
-- p_finance: { mode: 'none' | 'mine' | 'group', group_id? }
create function app.car_sync_entry(p_event public.car_events, p_finance jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_mode text := coalesce(p_finance ->> 'mode', 'none');
  v_group uuid := case when v_mode = 'group' then nullif(p_finance ->> 'group_id', '')::uuid end;
  v_old public.entries;
  v_id uuid;
  v_category text;
  v_shares jsonb;
  v_name text;
begin
  select * into v_old from public.entries where id = p_event.entry_id;

  if v_mode = 'none' or p_event.payment = 'card' or p_event.total_cents = 0 then
    -- No cartão, o valor já está na fatura: lançar de novo contaria duas vezes.
    if v_old.id is not null and app.can_edit_entry(v_old.owner_id, v_old.group_id) then
      perform public.stop_entry(v_old.id, v_old.start_month);
    end if;
    return null;
  end if;
  if v_mode = 'group' and v_group is null then raise exception 'Escolha o grupo do gasto.'; end if;
  if v_group is not null then
    perform app.require_member(v_group);
    if v_old.id is not null and v_old.group_id = v_group then
      -- Respeita a divisão, se alguém já ajustou no Nossas Contas.
      select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'basis_points', s.basis_points))
      into v_shares from public.entry_shares s where s.entry_id = v_old.id;
    else
      select jsonb_agg(jsonb_build_object('user_id', m.user_id,
        'basis_points', 10000 / m.n + case when m.pos <= 10000 % m.n then 1 else 0 end))
      into v_shares from (
        select user_id, count(*) over () as n, row_number() over (order by joined_at, user_id) as pos
        from public.group_members where group_id = v_group) m;
    end if;
  end if;
  v_category := coalesce(v_old.category, (
    select c.name from public.categories c
    where lower(c.name) = 'transporte'
      and case when v_group is null then c.owner_id = auth.uid() else c.group_id = v_group end), 'Outros');
  v_name := left((select c.name from public.cars c where c.id = p_event.car_id) || ': ' || lower(p_event.category), 60);

  v_id := public.save_entry(jsonb_build_object(
    'id', v_old.id, 'kind', 'expense', 'owner_id', coalesce(v_old.owner_id, auth.uid()), 'group_id', v_group,
    'name', v_name, 'amount_cents', p_event.total_cents, 'category', v_category,
    'due_day', extract(day from p_event.date)::int, 'recurring', false, 'shares', v_shares),
    p_event.date);
  perform public.set_paid((select series_id from public.entries where id = v_id), p_event.date, true);
  return v_id;
end $$;

-- O id vem do aparelho: reenviar o mesmo registro não cria outro.
create function public.car_save_event(p_event jsonb) returns uuid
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
    else coalesce(nullif(app.short_text(p_event ->> 'category', 30), ''), 'Outros') end;
  v.place := app.short_text(p_event ->> 'place', 60);
  v.lat := (p_event ->> 'lat')::double precision;
  v.lng := (p_event ->> 'lng')::double precision;
  v.note := app.short_text(p_event ->> 'note', 500);
  v.photo_path := nullif(p_event ->> 'photo_path', '');
  v.missed := coalesce((p_event ->> 'missed')::boolean, false);
  v.entry_id := v_old.entry_id;
  if v.kind = 'fuel' then
    v.fuel := coalesce(p_event ->> 'fuel', 'gasoline');
    v.milliliters := (p_event ->> 'milliliters')::int;
    v.full_tank := coalesce((p_event ->> 'full_tank')::boolean, true);
    if coalesce(v.milliliters, 0) <= 0 then raise exception 'Informe os litros.'; end if;
  end if;

  if v.date is null then raise exception 'Informe a data.'; end if;
  if v.date > app.today_br() + 1 then raise exception 'A data está no futuro.'; end if;
  if v.kind in ('fuel', 'km') and v.km is null then raise exception 'Informe a quilometragem.'; end if;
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
      full_tank = v.full_tank, missed = v.missed, payment = v.payment, photo_path = v.photo_path
    where id = v.id;
    delete from public.car_event_tasks where event_id = v.id;
  end if;
  insert into public.car_event_tasks (event_id, task_id) select v.id, unnest(v_tasks);

  -- Em dois passos: apagar o gasto também mexe nesta linha.
  v.entry_id := app.car_sync_entry(v, p_event -> 'finance');
  update public.car_events set entry_id = v.entry_id where id = v.id;
  return v.id;
end $$;

-- Devolve o caminho da foto, para o app apagar o arquivo.
create function public.car_delete_event(p_id uuid) returns text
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
  if v.created_by = v_me then perform app.car_sync_entry(v, '{"mode":"none"}'); end if;
  delete from public.car_events where id = p_id;
  return v.photo_path;
end $$;

create function public.car_list_events(p_car uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.require_car(p_car);
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.date desc, x.km desc nulls last, x.created_at desc) from (
      select e.id, e.kind, e.date, e.km, e.total_cents, e.category, e.place, e.lat, e.lng, e.note, e.fuel,
        e.milliliters, e.full_tank, e.missed, e.payment, e.photo_path, e.created_at,
        e.created_by = auth.uid() as mine,
        (select p.name from public.profiles p where p.id = e.created_by) as author,
        coalesce((select jsonb_agg(et.task_id) from public.car_event_tasks et where et.event_id = e.id), '[]') as tasks,
        case when n.id is null then jsonb_build_object('mode', 'none')
             when n.group_id is null then jsonb_build_object('mode', 'mine')
             else jsonb_build_object('mode', 'group', 'group_id', n.group_id) end as finance
      from public.car_events e left join public.entries n on n.id = e.entry_id
      where e.car_id = p_car) x), '[]');
end $$;

---------------------------------------------------------------------
-- Viagens
---------------------------------------------------------------------

create function public.car_save_trip(p_trip jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_me uuid := app.require_login(); v_id uuid := (p_trip ->> 'id')::uuid; v_car uuid := (p_trip ->> 'car_id')::uuid;
begin
  if exists (select 1 from public.car_trips where id = v_id) then
    update public.car_trips set name = app.short_text(p_trip ->> 'name', 60) where id = v_id and created_by = v_me;
    if not found then raise exception 'Só quem gravou a viagem pode mudar.' using errcode = '42501'; end if;
    return v_id;
  end if;
  perform app.require_car(v_car);
  insert into public.car_trips (id, car_id, created_by, name, started_at, ended_at, meters, incomplete, path)
  values (v_id, v_car, v_me, app.short_text(p_trip ->> 'name', 60), (p_trip ->> 'started_at')::timestamptz,
    (p_trip ->> 'ended_at')::timestamptz, (p_trip ->> 'meters')::int,
    coalesce((p_trip ->> 'incomplete')::boolean, false), coalesce(p_trip -> 'path', '[]'));
  return v_id;
end $$;

create function public.car_delete_trip(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.car_trips t where t.id = p_id and (t.created_by = app.require_login()
    or exists (select 1 from public.cars c where c.id = t.car_id and c.owner_id = auth.uid()));
  if not found then raise exception 'Viagem não encontrada.' using errcode = '42501'; end if;
end $$;

create function public.car_list_trips(p_car uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.require_car(p_car);
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.started_at desc) from (
    select t.id, t.name, t.started_at, t.ended_at, t.meters, t.incomplete, t.path,
      t.created_by = auth.uid() as mine,
      (select p.name from public.profiles p where p.id = t.created_by) as author
    from public.car_trips t where t.car_id = p_car order by t.started_at desc limit 200) x), '[]');
end $$;

---------------------------------------------------------------------
-- Backup
---------------------------------------------------------------------

create function public.car_export() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('exported_at', now(), 'cars', coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object(
    'tasks', coalesce((select jsonb_agg(to_jsonb(t) - 'notified') from public.car_tasks t where t.car_id = c.id), '[]'),
    'events', public.car_list_events(c.id),
    'trips', coalesce((select jsonb_agg(to_jsonb(t) order by t.started_at) from public.car_trips t where t.car_id = c.id), '[]')
  )), '[]'))
  from public.cars c where app.can_access_car(c.id)
$$;
