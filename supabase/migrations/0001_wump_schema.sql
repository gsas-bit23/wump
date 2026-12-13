-- Wump ("who dumps, and where") schema.
-- All tables prefixed wump_. Anon = read-only; writes only via SECURITY DEFINER RPCs
-- guarded by sha256(WUMP_INGEST_SECRET) stored in private.wump_config.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.wump_config (
  k text primary key,
  v text not null,
  updated_at timestamptz not null default now()
);
revoke all on table private.wump_config from public, anon, authenticated;

create or replace function private.wump_check(secret text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  expected text;
  got text;
begin
  if secret is null or length(secret) < 16 then
    raise exception 'unauthorized';
  end if;
  select v into expected from private.wump_config where k = 'ingest_hash';
  if expected is null then
    raise exception 'ingest secret not configured';
  end if;
  got := encode(pg_catalog.sha256(pg_catalog.convert_to(secret, 'UTF8')), 'hex');
  if got <> expected then
    raise exception 'unauthorized';
  end if;
end;
$$;
revoke all on function private.wump_check(text) from public, anon, authenticated;

-- 1. Cached sell maps per token mint (TTL 15-30 min)
create table if not exists public.wump_maps (
  mint text primary key,
  symbol text,
  name text,
  image text,
  price_usd double precision,
  pool text,
  verdict text,
  payload jsonb not null,
  computed_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '20 minutes'),
  credits_used int not null default 0
);
create index if not exists wump_maps_computed_idx on public.wump_maps (computed_at desc);

-- 2. Cached wallet exit habits (7-day TTL)
create table if not exists public.wump_wallet_habits (
  wallet text primary key,
  total_tokens int not null default 0,
  n_evaluated int not null default 0,
  n_closed int not null default 0,
  n_wins int not null default 0,
  med_exit_mult double precision,
  tp_med_mult double precision,
  tp_p25 double precision,
  tp_p75 double precision,
  win_rate real,
  rides_to_zero_rate real,
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);
create index if not exists wump_wallet_habits_exp_idx on public.wump_wallet_habits (expires_at);

-- 3. KOL timing materialized view built read-only over HitShit tables (kols, outcomes, shills)
create materialized view if not exists public.wump_kol_timing as
select
  k.channel,
  k.x_username,
  k.x_display_name,
  k.x_pfp_url,
  k.tg_title,
  k.tg_photo_url,
  k.tg_subscribers,
  count(o.shill_id) filter (where o.status = 'ok')::int as scored,
  count(o.shill_id) filter (where o.status = 'ok' and o.peak_ret >= 0.30 and o.ret_24h > -0.50)::int as hits,
  round((count(o.shill_id) filter (where o.status = 'ok' and o.peak_ret >= 0.30 and o.ret_24h > -0.50))::numeric
        / nullif(count(o.shill_id) filter (where o.status = 'ok'), 0), 4) as hit_rate,
  round((percentile_cont(0.5) within group (order by o.time_to_peak_min) filter (where o.status = 'ok' and o.time_to_peak_min is not null))::numeric, 1) as med_time_to_peak_min,
  round((percentile_cont(0.25) within group (order by o.time_to_peak_min) filter (where o.status = 'ok' and o.time_to_peak_min is not null))::numeric, 1) as p25_time_to_peak_min,
  round((percentile_cont(0.75) within group (order by o.time_to_peak_min) filter (where o.status = 'ok' and o.time_to_peak_min is not null))::numeric, 1) as p75_time_to_peak_min,
  round((percentile_cont(0.5) within group (order by o.peak_ret) filter (where o.status = 'ok' and o.peak_ret is not null))::numeric, 4) as med_peak_ret,
  round((percentile_cont(0.25) within group (order by o.peak_ret) filter (where o.status = 'ok' and o.peak_ret is not null))::numeric, 4) as p25_peak_ret,
  round((percentile_cont(0.75) within group (order by o.peak_ret) filter (where o.status = 'ok' and o.peak_ret is not null))::numeric, 4) as p75_peak_ret,
  round((percentile_cont(0.5) within group (order by o.ret_1h) filter (where o.status = 'ok' and o.ret_1h is not null))::numeric, 4) as med_ret_1h,
  round((percentile_cont(0.5) within group (order by o.ret_24h) filter (where o.status = 'ok' and o.ret_24h is not null))::numeric, 4) as med_ret_24h,
  round((percentile_cont(0.5) within group (order by o.dump_ret) filter (where o.status = 'ok' and o.dump_ret is not null))::numeric, 4) as med_dump_ret
from public.kols k
left join public.outcomes o on o.channel = k.channel
group by k.channel, k.x_username, k.x_display_name, k.x_pfp_url, k.tg_title, k.tg_photo_url, k.tg_subscribers;

create unique index if not exists wump_kol_timing_pk on public.wump_kol_timing (channel);

-- Population prior for KOL timing across all scored outcomes (used for shrinkage when n < 10)
create materialized view if not exists public.wump_kol_prior as
select
  'global'::text as id,
  count(*)::int as scored,
  round((percentile_cont(0.5) within group (order by time_to_peak_min))::numeric, 1) as med_time_to_peak_min,
  round((percentile_cont(0.25) within group (order by time_to_peak_min))::numeric, 1) as p25_time_to_peak_min,
  round((percentile_cont(0.75) within group (order by time_to_peak_min))::numeric, 1) as p75_time_to_peak_min,
  round((percentile_cont(0.5) within group (order by peak_ret))::numeric, 4) as med_peak_ret,
  round((percentile_cont(0.5) within group (order by ret_1h))::numeric, 4) as med_ret_1h,
  round((percentile_cont(0.5) within group (order by ret_24h))::numeric, 4) as med_ret_24h,
  round((percentile_cont(0.5) within group (order by dump_ret))::numeric, 4) as med_dump_ret
from public.outcomes
where status = 'ok';

create unique index if not exists wump_kol_prior_pk on public.wump_kol_prior (id);

-- 4. Crowd odds materialized view built read-only over POD's pod_graduations
-- Buckets by graduation mcap (p0 * 1e9) and horizon (1h, 6h, 24h)
create materialized view if not exists public.wump_crowd_odds as
with base as (
  select
    mint,
    p0 * 1e9 as mcap0,
    case
      when p0 * 1e9 < 30000 then '<30k'
      when p0 * 1e9 < 60000 then '30k-60k'
      when p0 * 1e9 < 150000 then '60k-150k'
      else '>150k'
    end as mcap_bucket,
    ret_1h,
    ret_6h,
    ret_24h
  from public.pod_graduations
  where p0 is not null and p0 > 0 and ret_1h is not null
),
horizons as (
  select '0-1h'::text as age_bucket, mcap_bucket, ret_1h as ret from base where ret_1h is not null
  union all
  select '1-6h'::text as age_bucket, mcap_bucket, ret_6h as ret from base where ret_6h is not null
  union all
  select '6-48h'::text as age_bucket, mcap_bucket, ret_24h as ret from base where ret_24h is not null
  union all
  select '0-1h'::text as age_bucket, 'all'::text as mcap_bucket, ret_1h as ret from base where ret_1h is not null
  union all
  select '1-6h'::text as age_bucket, 'all'::text as mcap_bucket, ret_6h as ret from base where ret_6h is not null
  union all
  select '6-48h'::text as age_bucket, 'all'::text as mcap_bucket, ret_24h as ret from base where ret_24h is not null
)
select
  age_bucket,
  mcap_bucket,
  count(*)::int as n,
  count(*) filter (where ret > 0)::int as held_count,
  round((count(*) filter (where ret > 0))::numeric / nullif(count(*), 0), 4) as held_pct,
  round((percentile_cont(0.5) within group (order by ret))::numeric, 4) as med_ret,
  round((percentile_cont(0.25) within group (order by ret))::numeric, 4) as p25_ret,
  round((percentile_cont(0.75) within group (order by ret))::numeric, 4) as p75_ret
from horizons
group by age_bucket, mcap_bucket;

create unique index if not exists wump_crowd_odds_pk on public.wump_crowd_odds (age_bucket, mcap_bucket);

-- 5. Backtest rows + summary (/accuracy reads these)
create table if not exists public.wump_backtest_rows (
  id bigserial primary key,
  run_id text not null,
  category text not null,
  mint text not null,
  symbol text,
  cohort text,
  t_freeze timestamptz,
  metric_json jsonb not null,
  created_at timestamptz not null default now(),
  unique (run_id, category, mint)
);
create index if not exists wump_backtest_rows_run_cat_idx on public.wump_backtest_rows (run_id, category);

create table if not exists public.wump_backtest_summary (
  run_id text primary key,
  computed_at timestamptz not null default now(),
  summary jsonb not null
);

-- 6. Credit & API usage tracking
create table if not exists public.wump_usage (
  day date not null,
  src text not null,
  rest int not null default 0,
  rest_by jsonb not null default '{}'::jsonb,
  helius jsonb not null default '{}'::jsonb,
  credits numeric not null default 0,
  updated_at timestamptz not null default now(),
  primary key (day, src)
);

-- 7. Per-IP rate limiting
create table if not exists public.wump_rate_limits (
  k text primary key,
  count int not null default 0,
  reset_at timestamptz not null
);
create index if not exists wump_rate_limits_reset_idx on public.wump_rate_limits (reset_at);

-- 8. Key-value store (population priors, featured tokens, devnet attestation metadata)
create table if not exists public.wump_kv (
  k text primary key,
  v jsonb not null,
  updated_at timestamptz not null default now()
);

-- RLS: anon read-only on public wump_ tables; revoke writes
do $$
declare t text;
begin
  foreach t in array array[
    'wump_maps','wump_wallet_habits','wump_backtest_rows','wump_backtest_summary',
    'wump_usage','wump_kv'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_read', t);
    execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated', t);
  end loop;
end $$;

-- Rate limits table: no direct anon read/write (only via RPC)
alter table public.wump_rate_limits enable row level security;
revoke all on table public.wump_rate_limits from public, anon, authenticated;

-- Materialized views: anon SELECT
grant select on public.wump_kol_timing, public.wump_kol_prior, public.wump_crowd_odds to anon, authenticated;

-- Helper: JSONB counter addition
create or replace function public.wump_jsonb_add(a jsonb, b jsonb)
returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(k, coalesce((a->>k)::numeric, 0) + coalesce((b->>k)::numeric, 0)), '{}'::jsonb)
  from (select jsonb_object_keys(coalesce(a, '{}'::jsonb)) k union select jsonb_object_keys(coalesce(b, '{}'::jsonb))) z
$$;

-- Generic guarded upsert RPC
create or replace function public.wump_ingest(secret text, tbl text, rows jsonb, conflict text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare
  cols text[];
  col_list text;
  upd text;
  n int;
begin
  perform private.wump_check(secret);
  if tbl not in ('wump_maps','wump_wallet_habits','wump_backtest_rows','wump_backtest_summary','wump_kv') then
    raise exception 'table not allowed';
  end if;
  if rows is null or jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) = 0 then
    return 0;
  end if;
  select array_agg(k order by k) into cols
  from (select distinct jsonb_object_keys(r) k from jsonb_array_elements(rows) r) s
  where exists (select 1 from information_schema.columns c
                where c.table_schema = 'public' and c.table_name = tbl and c.column_name = s.k);
  if cols is null then raise exception 'no valid columns'; end if;
  select string_agg(format('%I', c), ',') into col_list from unnest(cols) c;
  if conflict is null then
    execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1)',
                   tbl, col_list, col_list, tbl) using rows;
  else
    if exists (select 1 from unnest(string_to_array(conflict, ',')) x
               where not exists (select 1 from information_schema.columns c
                                 where c.table_schema = 'public' and c.table_name = tbl and c.column_name = trim(x))) then
      raise exception 'bad conflict target';
    end if;
    select string_agg(format('%I = excluded.%I', c, c), ',') into upd
    from unnest(cols) c where c <> all (string_to_array(replace(conflict, ' ', ''), ','));
    if upd is null then
      execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1) on conflict (%s) do nothing',
                     tbl, col_list, col_list, tbl, conflict) using rows;
    else
      execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1) on conflict (%s) do update set %s',
                     tbl, col_list, col_list, tbl, conflict, upd) using rows;
    end if;
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

-- Atomic usage increment
create or replace function public.wump_usage_add(
  secret text,
  p_src text,
  p_rest int,
  p_rest_by jsonb,
  p_helius jsonb,
  p_credits numeric
)
returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'utc')::date;
begin
  perform private.wump_check(secret);
  insert into public.wump_usage as u (day, src, rest, rest_by, helius, credits, updated_at)
  values (d, p_src, coalesce(p_rest, 0), coalesce(p_rest_by, '{}'), coalesce(p_helius, '{}'), coalesce(p_credits, 0), now())
  on conflict (day, src) do update set
    rest_by = public.wump_jsonb_add(u.rest_by, excluded.rest_by),
    helius = public.wump_jsonb_add(u.helius, excluded.helius),
    rest = u.rest + excluded.rest,
    credits = u.credits + excluded.credits,
    updated_at = now();
end $$;

-- Per-IP fixed-window rate limiter
create or replace function public.wump_rate_limit_check(
  secret text,
  p_key text,
  p_limit int,
  p_window_sec int
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
  v_reset timestamptz;
begin
  perform private.wump_check(secret);
  delete from public.wump_rate_limits where reset_at < now() - interval '2 hours';
  insert into public.wump_rate_limits as rl (k, count, reset_at)
  values (p_key, 1, now() + make_interval(secs => p_window_sec))
  on conflict (k) do update set
    count = case when rl.reset_at <= now() then 1 else rl.count + 1 end,
    reset_at = case when rl.reset_at <= now() then now() + make_interval(secs => p_window_sec) else rl.reset_at end
  returning count, reset_at into v_count, v_reset;
  return jsonb_build_object(
    'allowed', v_count <= p_limit,
    'count', v_count,
    'remaining', greatest(0, p_limit - v_count),
    'reset_at', v_reset
  );
end $$;

-- Refresh materialized views
create or replace function public.wump_refresh_views(secret text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.wump_check(secret);
  refresh materialized view public.wump_kol_timing;
  refresh materialized view public.wump_kol_prior;
  refresh materialized view public.wump_crowd_odds;
end $$;

-- Read-only DB size helper (public stats / health)
create or replace function public.wump_db_size()
returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'db_mb', round((pg_database_size(current_database())::numeric / (1024 * 1024)), 2)
  );
$$;

revoke all on function public.wump_ingest(text, text, jsonb, text) from public;
revoke all on function public.wump_usage_add(text, text, int, jsonb, jsonb, numeric) from public;
revoke all on function public.wump_rate_limit_check(text, text, int, int) from public;
revoke all on function public.wump_refresh_views(text) from public;
revoke all on function public.wump_jsonb_add(jsonb, jsonb) from public;
revoke all on function public.wump_db_size() from public;

grant execute on function public.wump_ingest(text, text, jsonb, text) to anon, authenticated;
grant execute on function public.wump_usage_add(text, text, int, jsonb, jsonb, numeric) to anon, authenticated;
grant execute on function public.wump_rate_limit_check(text, text, int, int) to anon, authenticated;
grant execute on function public.wump_refresh_views(text) to anon, authenticated;
grant execute on function public.wump_db_size() to anon, authenticated;
