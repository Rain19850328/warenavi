-- 진열보충: 카드에 쌓인 진열 요청(빈칸 포함)을 한 건씩 돌려준다.
-- 요청마다 이미 남기고 있는 작업로그(display_request)를 읽기만 한다. 저장 방식은 그대로다.
-- 전부 추가만 한다. 기존 키는 그대로 두고 requests 배열(최신 먼저)만 더한다.

-- 카드 한 장의 요청 이력을 찾는 인덱스(진열 요청 로그만).
create index if not exists warehouse_action_logs_display_request_idx
  on public.warehouse_action_logs (entity_id, id)
  where action = 'display_request' and entity = 'display';

create or replace function public.warehouse_display_request_row_json(p_row public.warehouse_display_requests)
returns jsonb
language plpgsql
stable
as $$
declare
  v_stock_today integer;
  v_stock_status text;
begin
  select s.real_qty
    into v_stock_today
  from public.stock_current s
  where s.item_code = p_row.item_code;

  select ss.stock_status
    into v_stock_status
  from public.sku_status ss
  where ss.sku_cd = p_row.item_code;

  return jsonb_build_object(
    'id', p_row.id,
    'request_date', to_char(p_row.request_date, 'YYYY-MM-DD'),
    'item_code', p_row.item_code,
    'item_name', p_row.item_name,
    'location_code', p_row.location_code,
    'db_stock', p_row.db_stock,
    'source', p_row.source,
    'sources', to_jsonb(p_row.sources),
    'request_note', p_row.request_note,
    'status', p_row.status,
    'done_at', p_row.done_at,
    'done_by_name', p_row.done_by_name,
    'taken_rack_code', p_row.taken_rack_code,
    'taken_qty', p_row.taken_qty,
    'requested_by_name', p_row.requested_by_name,
    'created_at', p_row.created_at,
    'stock_today', v_stock_today,
    'stock_status', coalesce(v_stock_status, ''),
    'racks', public.warehouse_item_racks(p_row.item_code),
    'stock_requested', exists (
      select 1
      from public.warehouse_stock_check_requests r
      where r.item_code = p_row.item_code
        and 'display' = any (r.sources)
        and r.check_date >= p_row.request_date
    ),
    'in_soldout', exists (
      select 1
      from public.warehouse_soldout_items so
      where so.item_code = p_row.item_code
        and so.soldout_date = p_row.request_date
    ),
    -- 이 카드에 쌓인 진열 요청 전부(빈 메모 포함), 최신 먼저
    'requests', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'note', coalesce(l.detail->>'note', ''),
          'source', coalesce(l.detail->>'source', ''),
          'name', l.actor_name,
          'at', l.created_at
        )
        order by l.id desc
      )
      from public.warehouse_action_logs l
      where l.action = 'display_request'
        and l.entity = 'display'
        and l.entity_id = p_row.id::text
    ), '[]'::jsonb)
  );
end;
$$;
