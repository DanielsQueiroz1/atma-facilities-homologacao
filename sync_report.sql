-- V14.6B.1 - homologação. Apenas cria rascunhos; nunca sobrescreve.
create or replace function public.atma_sync_new_report(p_work_order_id uuid,p_diagnosis text,p_service_description text,p_materials_used text,p_recommendations text,p_equipment_condition text)
returns text language plpgsql security definer set search_path = '' as $$
declare w public.work_orders%rowtype; r public.maintenance_reports%rowtype; c public.maintenance_reports.equipment_condition%type;
begin
 if auth.uid() is null then raise exception 'Sessão inválida'; end if;
 select * into w from public.work_orders where id=p_work_order_id for update;
 if not found or w.technician_id is distinct from auth.uid() or w.status::text <> 'in_progress' or not exists(select 1 from public.profiles p where p.id=auth.uid() and p.organization_id=w.organization_id and p.role::text='technician') then raise exception 'OS indisponível para sincronização'; end if;
 if p_equipment_condition is null or p_equipment_condition not in ('pending','operational','partially_operational','inoperative') then raise exception 'Condição inválida'; end if;
 c := p_equipment_condition;
 insert into public.maintenance_reports(work_order_id,technician_id,diagnosis,service_description,materials_used,recommendations,equipment_condition,status) values(p_work_order_id,auth.uid(),p_diagnosis,p_service_description,p_materials_used,p_recommendations,c,'draft') on conflict(work_order_id) do nothing;
 if found then return 'saved'; end if;
 select * into r from public.maintenance_reports where work_order_id=p_work_order_id;
 if r.status::text='draft' and r.technician_id=auth.uid() and row(r.diagnosis,r.service_description,r.materials_used,r.recommendations,r.equipment_condition) is not distinct from row(p_diagnosis,p_service_description,p_materials_used,p_recommendations,c) then return 'saved'; end if;
 return 'conflict';
end; $$;
revoke all on function public.atma_sync_new_report(uuid,text,text,text,text,text) from public,anon;
grant execute on function public.atma_sync_new_report(uuid,text,text,text,text,text) to authenticated;
