-- Cloud ERP & TallyPrime Connector storage.
-- Tables live in a schema the public API cannot read; access is only through key-checked functions.
create extension if not exists pgcrypto with schema extensions;
create schema if not exists tally_private;
revoke all on schema tally_private from public, anon, authenticated;

create table if not exists tally_private.connector (
  id boolean primary key default true check (id),
  key_hash text,
  settings jsonb not null default '{}'::jsonb,
  vouchers jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
insert into tally_private.connector (id) values (true) on conflict do nothing;

create table if not exists tally_private.sync_log (
  id bigint generated always as identity primary key,
  action text not null,
  ok boolean not null,
  code text not null,
  summary text not null,
  created_at timestamptz not null default now()
);
alter table tally_private.connector enable row level security;
alter table tally_private.sync_log enable row level security;

create or replace function tally_private.key_ok(p_key text) returns boolean
language sql security definer set search_path = '' as $$
  select coalesce((select extensions.crypt(p_key, key_hash) = key_hash from tally_private.connector), false);
$$;

-- Run once in the Supabase SQL editor to choose the connector key (12+ characters).
create or replace function public.tally_set_key(p_key text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if length(coalesce(p_key, '')) < 12 then raise exception 'Key must be at least 12 characters'; end if;
  update tally_private.connector set key_hash = extensions.crypt(p_key, extensions.gen_salt('bf', 10));
  return 'Connector key saved';
end $$;

-- Returns null when the key is wrong.
create or replace function public.tally_load(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not tally_private.key_ok(p_key) then return null; end if;
  return (select jsonb_build_object(
    'settings', c.settings,
    'vouchers', c.vouchers,
    'logs', coalesce((select jsonb_agg(to_jsonb(l) order by l.id desc)
                      from (select * from tally_private.sync_log order by id desc limit 10) l), '[]'::jsonb))
    from tally_private.connector c);
end $$;

create or replace function public.tally_save(p_key text, p_settings jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not tally_private.key_ok(p_key) then return false; end if;
  update tally_private.connector set settings = p_settings, updated_at = now();
  return true;
end $$;

create or replace function public.tally_record(p_key text, p_action text, p_ok boolean, p_code text, p_summary text, p_vouchers jsonb default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not tally_private.key_ok(p_key) then return false; end if;
  insert into tally_private.sync_log (action, ok, code, summary)
  values (left(p_action, 20), p_ok, left(p_code, 60), left(p_summary, 500));
  if p_vouchers is not null then
    update tally_private.connector set vouchers = p_vouchers, updated_at = now();
  end if;
  return true;
end $$;

revoke all on function public.tally_set_key(text) from public, anon, authenticated;
revoke all on function public.tally_load(text), public.tally_save(text, jsonb), public.tally_record(text, text, boolean, text, text, jsonb) from public;
grant execute on function public.tally_load(text), public.tally_save(text, jsonb), public.tally_record(text, text, boolean, text, text, jsonb) to anon, authenticated;
