-- Live paper-trading forward test (K3 KOL peak windows + C2 graduation hold odds).
-- Predictions are written the moment a new KOL call / pump.fun graduation appears, BEFORE the outcome exists,
-- and are append-only: no UPDATE / DELETE / TRUNCATE (enforced by triggers, even for the table owner),
-- anon = SELECT only, inserts only through SECURITY DEFINER RPCs guarded by sha256(WUMP_INGEST_SECRET).
-- Outcomes go into a separate append-only table (one row per prediction).
-- Reads HitShit tables (shills, outcomes) SELECT-only. Writes only wump_ tables.

create table if not exists public.wump_paper_predictions (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('k3', 'c2')),
  event_id text not null unique,            -- 'shill:<shills.id>' | 'grad:<mint>'
  mint text not null,
  symbol text,
  channel text,                              -- KOL channel (k3)
  event_ts timestamptz not null,             -- call ts (k3) | graduated_at (c2)
  seen_at timestamptz,                       -- when the source row appeared in its feed
  predicted_at timestamptz not null default now(),  -- always server now() (set by the RPC)
  resolve_after timestamptz not null,
  -- K3
  win_start timestamptz,
  win_end timestamptz,
  win_start_min double precision,
  win_end_min double precision,
  base_start timestamptz,
  base_end timestamptz,
  base_start_min double precision,
  base_end_min double precision,
  k3_source text check (k3_source in ('kol', 'pooled')),
  n_history int,
  lambda double precision,
  width_log double precision,
  -- C2
  prob double precision,
  bucket text check (bucket in ('low', 'medium', 'high')),
  base_rate double precision,
  -- raw features for later (pre-registered) selective rules; never edited
  features jsonb not null default '{}'::jsonb,
  model_version text not null,
  git_commit text not null,
  def_hash text not null
);
create index if not exists wump_paper_pred_kind_idx on public.wump_paper_predictions (kind, predicted_at desc);
create index if not exists wump_paper_pred_resolve_idx on public.wump_paper_predictions (resolve_after);

create table if not exists public.wump_paper_resolutions (
  prediction_id bigint primary key references public.wump_paper_predictions (id),
  resolved_at timestamptz not null default now(),
  status text not null check (status in ('ok', 'no_data', 'no_pool', 'late_data')),
  label boolean,              -- k3: peak inside predicted window; c2: held (ret_1h > 0)
  correct boolean,            -- k3: = label; c2: (prob >= 0.5) = label
  baseline_correct boolean,   -- k3: peak inside pooled same-width window; c2: (base_rate >= 0.5) = label
  ttp_min int,
  peak_at timestamptz,
  peak_ret double precision,
  price_at double precision,
  p0 double precision,
  p1h double precision,
  ret_1h double precision,
  brier_model double precision,
  brier_base double precision,
  source jsonb not null default '{}'::jsonb
);
create index if not exists wump_paper_res_time_idx on public.wump_paper_resolutions (resolved_at desc);

-- Append-only enforcement
create or replace function private.wump_paper_append_only()
returns trigger language plpgsql as $$
begin
  raise exception 'wump paper tables are append-only (% blocked on %)', tg_op, tg_table_name;
end $$;

drop trigger if exists wump_paper_pred_no_change on public.wump_paper_predictions;
create trigger wump_paper_pred_no_change before update or delete on public.wump_paper_predictions
  for each row execute function private.wump_paper_append_only();
drop trigger if exists wump_paper_pred_no_truncate on public.wump_paper_predictions;
create trigger wump_paper_pred_no_truncate before truncate on public.wump_paper_predictions
  for each statement execute function private.wump_paper_append_only();
drop trigger if exists wump_paper_res_no_change on public.wump_paper_resolutions;
create trigger wump_paper_res_no_change before update or delete on public.wump_paper_resolutions
  for each row execute function private.wump_paper_append_only();
drop trigger if exists wump_paper_res_no_truncate on public.wump_paper_resolutions;
create trigger wump_paper_res_no_truncate before truncate on public.wump_paper_resolutions
  for each statement execute function private.wump_paper_append_only();

do $$
declare t text;
begin
  foreach t in array array['wump_paper_predictions', 'wump_paper_resolutions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_read', t);
    execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated', t);
  end loop;
end $$;

-- Guarded insert of predictions. predicted_at is always server now(); rows whose outcome horizon has already
-- started to elapse past the point of being a forward prediction are rejected (skipped):
--   c2: must be predicted before graduated_at + 1h;  k3: before call ts + 24h.
create or replace function public.wump_paper_insert(secret text, rows jsonb)
returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform private.wump_check(secret);
  if rows is null or jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) = 0 then return 0; end if;
  insert into public.wump_paper_predictions (
    kind, event_id, mint, symbol, channel, event_ts, seen_at, resolve_after,
    win_start, win_end, win_start_min, win_end_min, base_start, base_end, base_start_min, base_end_min,
    k3_source, n_history, lambda, width_log, prob, bucket, base_rate, features, model_version, git_commit, def_hash)
  select r.kind, r.event_id, r.mint, r.symbol, r.channel, r.event_ts, r.seen_at, r.resolve_after,
    r.win_start, r.win_end, r.win_start_min, r.win_end_min, r.base_start, r.base_end, r.base_start_min, r.base_end_min,
    r.k3_source, r.n_history, r.lambda, r.width_log, r.prob, r.bucket, r.base_rate, coalesce(r.features, '{}'::jsonb),
    r.model_version, r.git_commit, r.def_hash
  from jsonb_populate_recordset(null::public.wump_paper_predictions, rows) r
  where (r.kind = 'c2' and now() < r.event_ts + interval '1 hour')
     or (r.kind = 'k3' and now() < r.event_ts + interval '24 hours')
  on conflict (event_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Guarded insert of resolutions (once per prediction; only after the prediction's resolve_after).
create or replace function public.wump_paper_resolve(secret text, rows jsonb)
returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform private.wump_check(secret);
  if rows is null or jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) = 0 then return 0; end if;
  insert into public.wump_paper_resolutions (
    prediction_id, status, label, correct, baseline_correct, ttp_min, peak_at, peak_ret, price_at,
    p0, p1h, ret_1h, brier_model, brier_base, source)
  select r.prediction_id, r.status, r.label, r.correct, r.baseline_correct, r.ttp_min, r.peak_at, r.peak_ret, r.price_at,
    r.p0, r.p1h, r.ret_1h, r.brier_model, r.brier_base, coalesce(r.source, '{}'::jsonb)
  from jsonb_populate_recordset(null::public.wump_paper_resolutions, rows) r
  join public.wump_paper_predictions p on p.id = r.prediction_id
  where now() >= p.resolve_after
  on conflict (prediction_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- A KOL's resolved call history at this moment (HitShit outcomes x shills, SELECT only), ordered by call time.
-- Same data rule as wump_refresh_kol_ttp / research: outcomes.status = 'ok', time_to_peak_min not null,
-- shills.ts <= now() - 24h.
create or replace function public.wump_paper_kol_history(p_channel text)
returns table (ts timestamptz, ttp int)
language sql stable security definer set search_path = public as $$
  select s.ts, least(1440, greatest(0, o.time_to_peak_min))::int
  from public.outcomes o
  join public.shills s on s.id = o.shill_id
  where o.channel = p_channel and s.channel = p_channel
    and o.status = 'ok' and o.time_to_peak_min is not null and s.ts <= now() - interval '24 hours'
  order by s.ts, s.id
$$;

-- Running score (public, read-only). K3 headline uses calls with a per-KOL window (n_history >= 10), as pre-registered.
create or replace view public.wump_paper_summary with (security_invoker = true) as
select
  p.kind,
  count(*)::int as n_predictions,
  count(*) filter (where r.prediction_id is null)::int as n_pending,
  count(*) filter (where r.status = 'ok')::int as n_resolved,
  count(*) filter (where r.status is not null and r.status <> 'ok')::int as n_no_data,
  count(*) filter (where r.status = 'ok' and (p.kind = 'c2' or p.k3_source = 'kol'))::int as n_scored,
  count(*) filter (where r.status = 'ok' and (p.kind = 'c2' or p.k3_source = 'kol') and r.correct)::int as n_correct,
  count(*) filter (where r.status = 'ok' and (p.kind = 'c2' or p.k3_source = 'kol') and r.baseline_correct)::int as n_baseline_correct,
  sum(r.brier_model) filter (where r.status = 'ok' and p.kind = 'c2')::double precision as brier_model_sum,
  sum(r.brier_base) filter (where r.status = 'ok' and p.kind = 'c2')::double precision as brier_base_sum,
  count(*) filter (where r.status = 'ok' and p.kind = 'c2' and r.label)::int as n_label_true,
  min(p.predicted_at) as first_predicted_at,
  max(p.predicted_at) as last_predicted_at,
  min(p.resolve_after) filter (where r.prediction_id is null) as next_resolve_after,
  max(r.resolved_at) as last_resolved_at
from public.wump_paper_predictions p
left join public.wump_paper_resolutions r on r.prediction_id = p.id
group by p.kind;

revoke all on function public.wump_paper_insert(text, jsonb) from public;
revoke all on function public.wump_paper_resolve(text, jsonb) from public;
revoke all on function public.wump_paper_kol_history(text) from public;
grant execute on function public.wump_paper_insert(text, jsonb) to anon, authenticated;
grant execute on function public.wump_paper_resolve(text, jsonb) to anon, authenticated;
grant execute on function public.wump_paper_kol_history(text) to anon, authenticated;
grant select on public.wump_paper_summary to anon, authenticated;
