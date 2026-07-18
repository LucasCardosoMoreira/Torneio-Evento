-- Orçamento atômico do plano gratuito Challonge. A aplicação usa no máximo
-- 450 chamadas/mês e preserva margem abaixo da franquia externa de 500.

create or replace function public.evento_consume_challonge_budget(request_limit integer default 450)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_month date := date_trunc('month', now())::date;
  new_count integer;
  safe_limit integer := least(greatest(request_limit, 1), 450);
begin
  insert into public.challonge_usage(month_start, request_count, updated_at)
  values (current_month, 1, now())
  on conflict (month_start) do update
    set request_count = public.challonge_usage.request_count + 1,
        updated_at = now()
    where public.challonge_usage.request_count < safe_limit
  returning request_count into new_count;

  if new_count is null then
    raise exception 'CHALLONGE_FREE_LIMIT_REACHED';
  end if;
  return new_count;
end;
$$;

revoke all on function public.evento_consume_challonge_budget(integer) from public, anon, authenticated;
grant execute on function public.evento_consume_challonge_budget(integer) to service_role;

