-- App do carro: regras de acesso. Fica por último para valer sobre tudo.
-- Ninguém lê nem escreve direto nas tabelas: só pelas funções.

do $$
declare t text; f regprocedure;
begin
  foreach t in array array['cars', 'car_tasks', 'car_events', 'car_event_tasks', 'car_trips', 'car_push_subscriptions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p
           where (p.pronamespace = 'public'::regnamespace and p.proname like 'car\_%')
              or (p.pronamespace = 'app'::regnamespace and (p.proname like 'car\_%'
                  or p.proname in ('today_br', 'can_access_car', 'require_car', 'short_text', 'seed_car_tasks')))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
alter table app.car_secrets enable row level security;
revoke all on app.car_secrets from public, anon, authenticated, service_role;

grant execute on function
  public.car_home(), public.car_save(jsonb), public.car_delete(uuid),
  public.car_set_parked(uuid, double precision, double precision, text),
  public.car_save_task(jsonb), public.car_delete_task(uuid),
  public.car_save_event(jsonb), public.car_delete_event(uuid), public.car_list_events(uuid),
  public.car_save_trip(jsonb), public.car_delete_trip(uuid), public.car_list_trips(uuid),
  public.car_save_push(text, text, text), public.car_remove_push(text), public.car_export()
to authenticated;

grant execute on function public.car_push_keys(text, text, text), public.car_claim_reminders(text) to service_role;
grant select, delete on public.car_push_subscriptions to service_role;

-- Fotos das notas: bucket privado, uma pasta por carro.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('car-receipts', 'car-receipts', false, 3145728, array['image/jpeg'])
on conflict (id) do nothing;

create function app.can_access_receipt(p_name text) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  return app.can_access_car(((storage.foldername(p_name))[1])::uuid);
exception when invalid_text_representation then
  return false;
end $$;
revoke all on function app.can_access_receipt(text) from public, anon;
grant execute on function app.can_access_receipt(text) to authenticated;

create policy car_receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'car-receipts' and app.can_access_receipt(name));
create policy car_receipts_add on storage.objects for insert to authenticated
  with check (bucket_id = 'car-receipts' and app.can_access_receipt(name));
create policy car_receipts_change on storage.objects for update to authenticated
  using (bucket_id = 'car-receipts' and app.can_access_receipt(name))
  with check (bucket_id = 'car-receipts' and app.can_access_receipt(name));
create policy car_receipts_remove on storage.objects for delete to authenticated
  using (bucket_id = 'car-receipts' and app.can_access_receipt(name));
