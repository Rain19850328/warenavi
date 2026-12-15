-- 권한설정 화면의 [계정 삭제]: 관리자가 직원 계정을 지운다.
-- 계정 원본(auth.users)은 Edge Function 이 지우고, 여기서는 먼저 확인·권한 줄 삭제·기록을 한다.
-- 순서: 이 함수(확인 + 권한 줄 삭제 + 기록) → auth 계정 삭제.
--   auth 삭제가 실패해도 남는 것은 '직원' 권한의 계정뿐이라(권한이 올라가지 않음) 안전하다.
-- 창고네비 계정은 MOPS 로그인 계정과 같으므로 지우면 MOPS 에도 못 들어간다(사용자 결정 2026-12-15).

create or replace function public.warehouse_delete_user_role(
  p_user_id uuid,
  p_email text default '',
  p_display_name text default '',
  p_actor_user_id uuid default null,
  p_actor_email text default '',
  p_actor_name text default ''
)
returns jsonb
language plpgsql
as $$
declare
  v_old text;
  v_admins integer;
begin
  if p_user_id is null then
    raise exception '계정이 지정되지 않았습니다.';
  end if;
  if p_actor_user_id is not null and p_user_id = p_actor_user_id then
    raise exception '내 계정은 지울 수 없습니다.';
  end if;

  lock table public.warehouse_user_roles in share row exclusive mode;

  if (public.warehouse_get_user_role(p_actor_user_id) ->> 'role') <> 'admin' then
    raise exception '관리자만 계정을 지울 수 있습니다.';
  end if;

  select r.role into v_old
  from public.warehouse_user_roles r
  where r.user_id = p_user_id;

  select count(*) into v_admins
  from public.warehouse_user_roles r
  where r.role = 'admin';

  if v_old = 'admin' and v_admins <= 1 then
    raise exception '마지막 관리자는 지울 수 없습니다. 먼저 다른 계정을 관리자로 지정하세요.';
  end if;

  delete from public.warehouse_user_roles r where r.user_id = p_user_id;

  perform public.warehouse_log_action(
    'user_delete',
    'user_role',
    p_user_id::text,
    null,
    null,
    jsonb_build_object(
      'target_email', trim(coalesce(p_email, '')),
      'target_name', trim(coalesce(p_display_name, '')),
      'old', v_old
    ),
    'web',
    p_actor_user_id,
    p_actor_email,
    p_actor_name
  );

  return jsonb_build_object('ok', true, 'user_id', p_user_id, 'old_role', v_old);
end;
$$;

revoke all on function public.warehouse_delete_user_role(uuid, text, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.warehouse_delete_user_role(uuid, text, text, uuid, text, text) to service_role;
