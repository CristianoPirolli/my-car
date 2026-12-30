-- App do carro: tabelas.
-- Divide o banco com o Nossas Contas (my-finance) e usa dele os perfis, os
-- grupos e os gastos. Tudo daqui começa com "car_". Nada de lá é alterado.

create table public.cars (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles on delete cascade,
  -- Preenchido = as pessoas do grupo também veem e registram.
  group_id uuid references public.groups on delete set null,
  name text not null,
  model text not null default '',
  year smallint check (year between 1900 and 2100),
  fuel text not null default 'gasoline' check (fuel in ('gasoline', 'flex', 'ethanol', 'diesel', 'gnv')),
  tank_liters numeric(5, 1) check (tank_liters between 1 and 500),
  city_kml numeric(4, 1) check (city_kml between 1 and 99),
  road_kml numeric(4, 1) check (road_kml between 1 and 99),
  -- Ponto de partida aproximado. Deixa de valer no primeiro registro com km.
  initial_km int not null check (initial_km between 0 and 2000000),
  initial_date date not null,
  parked_lat double precision check (parked_lat between -90 and 90),
  parked_lng double precision check (parked_lng between -180 and 180),
  parked_note text,
  parked_at timestamptz,
  created_at timestamptz not null default now(),
  check ((parked_lat is null) = (parked_lng is null))
);
create index cars_owner on public.cars (owner_id);
create index cars_group on public.cars (group_id) where group_id is not null;

-- O que precisa ser feito de tempos em tempos.
create table public.car_tasks (
  id uuid primary key default gen_random_uuid(),
  car_id uuid not null references public.cars on delete cascade,
  kind text not null check (kind in ('maintenance', 'document')),
  name text not null,
  every_km int check (every_km between 100 and 500000),
  every_months smallint check (every_months between 1 and 240),
  -- Só em documentos: o vencimento atual.
  due_date date,
  -- Última vez feita antes de usar o app, se a pessoa souber.
  last_km int check (last_km between 0 and 2000000),
  last_date date,
  -- Se falhar, pode estragar o motor ou causar acidente: aparece primeiro.
  critical boolean not null default false,
  hint text not null default '',
  position smallint not null default 100,
  -- Último aviso enviado, para não repetir.
  notified text,
  check (kind = 'document' or due_date is null),
  check (kind = 'document' or every_km is not null or every_months is not null)
);
create index car_tasks_car on public.car_tasks (car_id);

-- Tudo o que aconteceu com o carro: abastecimento, serviço, outro gasto ou leitura do hodômetro.
create table public.car_events (
  id uuid primary key,
  car_id uuid not null references public.cars on delete cascade,
  created_by uuid references public.profiles on delete set null,
  kind text not null check (kind in ('fuel', 'service', 'expense', 'km')),
  date date not null,
  km int check (km between 0 and 2000000),
  total_cents bigint not null default 0 check (total_cents between 0 and 100000000),
  category text not null,
  place text not null default '',
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  note text not null default '',
  fuel text check (fuel in ('gasoline', 'ethanol', 'diesel', 'gnv')),
  milliliters int check (milliliters between 1 and 1000000),
  full_tank boolean,
  -- Faltou registrar um abastecimento antes deste: a média não pode atravessar.
  missed boolean not null default false,
  payment text not null default 'cash' check (payment in ('cash', 'card')),
  photo_path text,
  -- O gasto correspondente no Nossas Contas.
  entry_id uuid references public.entries on delete set null,
  created_at timestamptz not null default now(),
  check ((kind = 'fuel') = (milliliters is not null)),
  check ((kind = 'fuel') = (full_tank is not null)),
  check (kind not in ('fuel', 'km') or km is not null),
  check ((lat is null) = (lng is null))
);
create index car_events_car on public.car_events (car_id, date desc);
create index car_events_entry on public.car_events (entry_id) where entry_id is not null;
create index car_events_author on public.car_events (created_by);

create table public.car_event_tasks (
  event_id uuid not null references public.car_events on delete cascade,
  task_id uuid not null references public.car_tasks on delete cascade,
  primary key (event_id, task_id)
);
create index car_event_tasks_task on public.car_event_tasks (task_id);

create table public.car_trips (
  id uuid primary key,
  car_id uuid not null references public.cars on delete cascade,
  created_by uuid references public.profiles on delete set null,
  name text not null default '',
  started_at timestamptz not null,
  ended_at timestamptz not null,
  meters int not null check (meters between 0 and 10000000),
  -- O GPS parou no meio do caminho: a distância pode estar menor que a real.
  incomplete boolean not null default false,
  -- [[lat, lng], ...], já reduzido no aparelho.
  path jsonb not null default '[]' check (jsonb_typeof(path) = 'array' and jsonb_array_length(path) <= 2000),
  check (ended_at >= started_at)
);
create index car_trips_car on public.car_trips (car_id, started_at desc);
create index car_trips_author on public.car_trips (created_by);

-- Aparelhos que recebem avisos do carro. Separados dos do Nossas Contas,
-- senão um app receberia os avisos do outro.
create table public.car_push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  user_id uuid not null references public.profiles on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index car_push_user on public.car_push_subscriptions (user_id);

-- Chaves internas dos avisos. Fica no esquema "app", que a API não expõe.
-- O par de chaves é criado pela função car-reminders na primeira execução.
create table app.car_secrets (
  only_row boolean primary key default true check (only_row),
  cron_key text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  push_public text,
  push_private text
);
insert into app.car_secrets default values;
