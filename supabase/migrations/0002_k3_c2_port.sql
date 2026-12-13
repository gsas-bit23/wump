-- Port of the pre-registered winners (research repo PREREG 24bc36e / FREEZE 1e83f69):
--   K3  per-KOL peak-time window  -> wump_kol_ttp + wump_kv['kol_pooled_ttp_hist']
--   C2  crowd "held 1h" odds       -> wump_crowd_features (cached per mint forever)
-- Reads HitShit tables (outcomes, shills) SELECT-only. Writes only wump_ tables.

-- 1. Per-KOL resolved time_to_peak lists (only calls whose 24h outcome is resolved: shills.ts <= now() - 24h)
create table if not exists public.wump_kol_ttp (
  channel text primary key,
  ttp int[] not null,
  n int not null,
  updated_at timestamptz not null default now()
);

-- 2. Crowd C2 features + probability per pump.fun graduate (features are fixed at graduation -> cache forever)
create table if not exists public.wump_crowd_features (
  mint text primary key,
  graduated_at timestamptz not null,
  curve text,
  creator text,
  create_slot bigint,
  n_curve_txs int,
  features jsonb not null,
  prob real not null,
  bucket text not null check (bucket in ('low', 'medium', 'high')),
  model_version text not null,
  helius_credits int,
  computed_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['wump_kol_ttp', 'wump_crowd_features'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_read', t);
    execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated', t);
  end loop;
end $$;

-- 3. Extend the guarded ingest allowlist with wump_crowd_features (same body as 0001 otherwise)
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
  if tbl not in ('wump_maps','wump_wallet_habits','wump_backtest_rows','wump_backtest_summary','wump_kv','wump_crowd_features') then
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

-- 4. In-database K3 refresh: rebuild wump_kol_ttp and the pooled 0..1440 histogram from outcomes x shills.
--    Throttled: returns early (refreshed=false) if the last refresh is younger than p_min_age_sec, so the web
--    app can call it on demand without a background worker. Same data rule as research 01_snapshot_kol_crowd:
--    outcomes.status = 'ok' and time_to_peak_min is not null, joined to shills by id; plus shills.ts <= now()-24h.
create or replace function public.wump_refresh_kol_ttp(secret text, p_min_age_sec int default 3300)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  last_at timestamptz;
  n_calls int;
  n_kols int;
  hist jsonb;
begin
  perform private.wump_check(secret);
  select updated_at into last_at from public.wump_kv where k = 'kol_pooled_ttp_hist';
  if last_at is not null and last_at > now() - make_interval(secs => greatest(0, p_min_age_sec)) then
    return jsonb_build_object('refreshed', false, 'updated_at', last_at);
  end if;
  -- serialize concurrent refreshes
  perform pg_advisory_xact_lock(hashtext('wump_refresh_kol_ttp'));

  create temp table if not exists _wump_ttp (channel text, ttp int) on commit drop;
  truncate _wump_ttp;
  insert into _wump_ttp (channel, ttp)
  select o.channel, least(1440, greatest(0, o.time_to_peak_min))
  from public.outcomes o
  join public.shills s on s.id = o.shill_id
  where o.status = 'ok' and o.time_to_peak_min is not null and s.ts <= now() - interval '24 hours';

  select count(*), count(distinct channel) into n_calls, n_kols from _wump_ttp;
  if n_calls = 0 then
    return jsonb_build_object('refreshed', false, 'reason', 'no resolved calls');
  end if;

  delete from public.wump_kol_ttp where true;
  insert into public.wump_kol_ttp (channel, ttp, n, updated_at)
  select channel, array_agg(ttp order by ttp), count(*)::int, now() from _wump_ttp group by channel;

  select jsonb_agg(coalesce(c.cnt, 0) order by g.m) into hist
  from generate_series(0, 1440) g(m)
  left join (select ttp, count(*)::int cnt from _wump_ttp group by ttp) c on c.ttp = g.m;

  insert into public.wump_kv (k, v, updated_at)
  values ('kol_pooled_ttp_hist', jsonb_build_object('counts', hist, 'nCalls', n_calls, 'nKols', n_kols, 'asOf', now()), now())
  on conflict (k) do update set v = excluded.v, updated_at = excluded.updated_at;

  return jsonb_build_object('refreshed', true, 'nCalls', n_calls, 'nKols', n_kols, 'updated_at', now());
end $$;

revoke all on function public.wump_refresh_kol_ttp(text, int) from public;
grant execute on function public.wump_refresh_kol_ttp(text, int) to anon, authenticated;
