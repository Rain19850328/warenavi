-- 이형포장: 같은 날 같은 묶음번호가 다른 주문서(파일 이름)로 다시 들어오면 새 묶음을 만들지 않고 기존 묶음을 갱신한다.
-- 2026-12-14 '20261214 주문리스트.xlsx'를 '…주문리스트2.xlsx'로 다시 출력해 같은 19건이 박스 20~38로 한 번 더 저장된 일 때문.
-- 인자·돌려주는 값은 그대로(돌려주는 값에 merged = 다른 주문서 묶음에 합친 묶음 수 추가). MOPS warehouse_irregular.py 가 부른다.
create or replace function public.warehouse_import_irregular_items(
  p_date date,
  p_batch_key text,
  p_items jsonb,
  p_actor_name text
)
returns jsonb
language plpgsql
as $$
declare
  v_batch text := trim(coalesce(p_batch_key, ''));
  v_items jsonb := coalesce(p_items, '[]'::jsonb);
  v_bundle_nos text[] := '{}'::text[];
  v_unknown text[] := '{}'::text[];
  v_inserted integer := 0;
  v_updated integer := 0;
  v_deleted integer := 0;
  v_stale integer := 0;
  v_lines integer := 0;
  v_merged integer := 0;
begin
  if p_date is null then
    raise exception '날짜가 필요합니다';
  end if;

  if jsonb_typeof(v_items) <> 'array' then
    raise exception '이형 목록 형식이 올바르지 않습니다';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('warehouse_irregular_import:' || to_char(p_date, 'YYYY-MM-DD') || ':' || v_batch, 0)
  );

  drop table if exists tmp_irregular_src;
  create temporary table tmp_irregular_src on commit drop as
  select
    trim(coalesce(e.bundle_no, '')) as bundle_no,
    trim(coalesce(e.item_code, '')) as code,
    max(trim(coalesce(e.item_name, ''))) as src_name,
    max(trim(coalesce(e.location_code, ''))) as src_location,
    coalesce(sum(round(coalesce(e.qty, 0))), 0)::integer as src_qty
  from jsonb_to_recordset(v_items) as e(
    bundle_no text,
    item_code text,
    item_name text,
    location_code text,
    qty numeric
  )
  where trim(coalesce(e.bundle_no, '')) <> ''
    and trim(coalesce(e.item_code, '')) <> ''
  group by 1, 2;

  -- 같은 날 다른 주문서(파일 이름)로 이미 저장된 묶음번호면 새로 만들지 않고 그 묶음을 갱신한다.
  -- (같은 주문서를 이름만 바꿔 다시 출력하면 같은 주문이 박스 번호를 새로 받아 두 번 나오던 문제, 2026-12-14)
  -- 이번 주문서에 이미 그 묶음이 있으면 이번 주문서 것을 쓴다. 다른 주문서가 여럿이면 먼저 저장된 것.
  alter table tmp_irregular_src add column target_batch text;
  update tmp_irregular_src s
  set target_batch = coalesce(
    (
      select o.batch_key
      from public.warehouse_irregular_bundles o
      where o.work_date = p_date
        and o.bundle_no = s.bundle_no
        and o.batch_key <> v_batch
        and not exists (
          select 1 from public.warehouse_irregular_bundles c
          where c.work_date = p_date and c.batch_key = v_batch and c.bundle_no = s.bundle_no
        )
      order by o.created_at, o.batch_key
      limit 1
    ),
    v_batch
  );

  select count(distinct s.bundle_no)
    into v_merged
  from tmp_irregular_src s
  where s.target_batch <> v_batch;

  select coalesce(array_agg(distinct s.bundle_no), '{}'::text[]), count(*)
    into v_bundle_nos, v_lines
  from tmp_irregular_src s;

  -- 묶음번호 없이 상품별로 보내던 이전 MOPS가 호출하면 목록이 통째로 비워지므로 막는다.
  if v_lines = 0 and jsonb_array_length(v_items) > 0 then
    raise exception '이형리스트에 묶음번호가 없습니다. MOPS를 최신 버전으로 업데이트한 뒤 다시 출력하세요';
  end if;

  select coalesce(array_agg(distinct s.code order by s.code), '{}'::text[])
    into v_unknown
  from tmp_irregular_src s
  where not exists (select 1 from public.items i where i.code = s.code);

  with up as (
    insert into public.warehouse_irregular_bundles as t (
      work_date, batch_key, bundle_no, status, stale, export_count, last_exported_at
    )
    select p_date, s.target_batch, s.bundle_no, '대기', false, 1, now()
    from tmp_irregular_src s
    group by s.target_batch, s.bundle_no
    on conflict (work_date, batch_key, bundle_no)
    do update set
      last_exported_at = excluded.last_exported_at,
      export_count = t.export_count + 1,
      stale = false
    returning (t.xmax = 0) as was_inserted
  )
  select
    count(*) filter (where up.was_inserted),
    count(*) filter (where not up.was_inserted)
    into v_inserted, v_updated
  from up;

  insert into public.warehouse_irregular_bundle_items as t (
    bundle_id, item_code, item_name, location_code, qty
  )
  select
    b.id,
    s.code,
    coalesce(nullif(s.src_name, ''), i.name, ''),
    coalesce(nullif(s.src_location, ''), i.location_code, ''),
    s.src_qty
  from tmp_irregular_src s
  join public.warehouse_irregular_bundles b
    on b.work_date = p_date and b.batch_key = s.target_batch and b.bundle_no = s.bundle_no
  left join public.items i on i.code = s.code
  on conflict (bundle_id, item_code)
  do update set
    qty = excluded.qty,
    item_name = excluded.item_name,
    location_code = excluded.location_code;

  -- 묶음은 남았는데 이번 출력에서 빠진 상품 줄은 지운다.
  delete from public.warehouse_irregular_bundle_items x
  using public.warehouse_irregular_bundles b
  where x.bundle_id = b.id
    and b.work_date = p_date
    and exists (
      select 1 from tmp_irregular_src t where t.bundle_no = b.bundle_no and t.target_batch = b.batch_key
    )
    and not exists (
      select 1 from tmp_irregular_src s where s.bundle_no = b.bundle_no and s.code = x.item_code
    );

  -- 같은 (날짜, 주문서)인데 이번 출력에서 빠진 묶음: 손대지 않은 대기 건은 삭제, 나머지는 제외 표시
  delete from public.warehouse_irregular_bundles b
  where b.work_date = p_date
    and b.batch_key = v_batch
    and not (b.bundle_no = any (v_bundle_nos))
    and b.status = '대기'
    and b.expected_box_count is null;
  get diagnostics v_deleted = row_count;

  update public.warehouse_irregular_bundles b
  set stale = true
  where b.work_date = p_date
    and b.batch_key = v_batch
    and not (b.bundle_no = any (v_bundle_nos));
  get diagnostics v_stale = row_count;

  perform public.warehouse_log_action(
    'irregular_import',
    'irregular',
    v_batch,
    p_date,
    null,
    jsonb_build_object(
      'batch_key', v_batch,
      'inserted', v_inserted,
      'updated', v_updated,
      'stale', v_stale,
      'deleted', v_deleted,
      'lines', v_lines,
      'merged', v_merged,
      'skipped', to_jsonb(v_unknown)
    ),
    'mops',
    null,
    '',
    p_actor_name
  );

  return jsonb_build_object(
    'ok', true,
    'inserted', v_inserted,
    'updated', v_updated,
    'stale', v_stale,
    'deleted', v_deleted,
    'lines', v_lines,
    'merged', v_merged,
    'skipped', to_jsonb(v_unknown)
  );
end;
$$;
