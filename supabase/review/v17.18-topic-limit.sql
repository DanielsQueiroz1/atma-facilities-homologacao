-- Proposta para homologação. Conferir as rotinas implantadas e esvaziar
-- as filas offline legadas antes de aplicar. Os vínculos existentes são preservados.
begin;

create function public.atma_v1718_guard_topic_photo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    topic_key text;
    occupied boolean;
begin
    if tg_table_name = 'checklist_item_photos' then
        if tg_op = 'UPDATE' then
            if row(new.execution_id, new.item_id, new.photo_id)
               is not distinct from row(old.execution_id, old.item_id, old.photo_id) then
                return new;
            end if;
        end if;
        topic_key := 'checklist:' || new.execution_id || ':' || new.item_id;
    else
        if tg_op = 'UPDATE' then
            if row(new.preventive_task_id, new.photo_id)
               is not distinct from row(old.preventive_task_id, old.photo_id) then
                return new;
            end if;
        end if;
        topic_key := 'preventive:' || new.preventive_task_id;
    end if;

    -- O SELECT após o lock deve ler os vínculos do commit anterior.
    if current_setting('transaction_isolation') <> 'read committed' then
        raise exception 'Use READ COMMITTED para vincular fotografias';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(topic_key, 1718));

    if tg_table_name = 'checklist_item_photos' then
        select exists (
            select 1 from public.checklist_item_photos as link
            where link.execution_id = new.execution_id and link.item_id = new.item_id
              and link.photo_id = new.photo_id
        ) into occupied;
        if occupied and tg_op = 'INSERT' then
            return new; -- A restrição única existente trata a repetição do mesmo vínculo.
        end if;
        select exists (
            select 1 from public.checklist_item_photos as link
            where link.execution_id = new.execution_id and link.item_id = new.item_id
              and link.photo_id is distinct from new.photo_id
        ) into occupied;
    else
        select exists (
            select 1 from public.work_order_preventive_task_photos as link
            where link.preventive_task_id = new.preventive_task_id and link.photo_id = new.photo_id
        ) into occupied;
        if occupied and tg_op = 'INSERT' then
            return new;
        end if;
        select exists (
            select 1 from public.work_order_preventive_task_photos as link
            where link.preventive_task_id = new.preventive_task_id
              and link.photo_id is distinct from new.photo_id
        ) into occupied;
    end if;

    if occupied then
        raise exception 'Já existe fotografia vinculada a este tópico' using errcode = '23514';
    end if;
    return new;
end;
$$;
revoke all on function public.atma_v1718_guard_topic_photo() from public, anon, authenticated;

create trigger atma_v1718_single_checklist_photo
before insert or update of execution_id, item_id, photo_id on public.checklist_item_photos
for each row execute function public.atma_v1718_guard_topic_photo();

create trigger atma_v1718_single_preventive_photo
before insert or update of preventive_task_id, photo_id on public.work_order_preventive_task_photos
for each row execute function public.atma_v1718_guard_topic_photo();
commit;
