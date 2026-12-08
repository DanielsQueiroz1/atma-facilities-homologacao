-- Somente leitura. Executar em htiqrhblsisrjbbjpvdd com acesso ao catálogo.
begin read only;

select p.oid::regprocedure as routine, pg_get_functiondef(p.oid) as definition
from pg_proc as p
join pg_namespace as n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind = 'f'
  and p.proname ~ '(checklist|signature|preventive_task|work_order_photo|submit_work_order|maintenance_report|pdf_content)'
order by p.oid::regprocedure::text;

select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where (schemaname = 'storage' and tablename = 'objects')
   or (schemaname = 'public' and tablename in (
       'work_orders', 'work_order_photos', 'checklist_item_photos', 'work_order_preventive_task_photos'
   ))
order by schemaname, tablename, policyname;

select conrelid::regclass as relation, conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid in (
    'public.work_order_photos'::regclass, 'public.checklist_item_photos'::regclass,
    'public.work_order_preventive_task_photos'::regclass
);

commit;
