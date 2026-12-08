const check=r=>{if(r.error)throw r.error;return r.data;};
export async function prepareChecklists(db,template,orders,old){
 const result={...old};
 const items=check(await db.from('checklist_items').select('id,question,position,required,requires_measurement,measurement_unit').eq('template_id',template).order('position'));
 for(const w of orders.filter(w=>w.status==='in_progress')){
  if(Object.keys(result[w.id]?.pending||{}).length)continue;
  delete result[w.id];
  if(w.maintenance_type==='corrective')continue;
  const tasks=check(await db.from('work_order_preventive_tasks').select('id').eq('work_order_id',w.id).limit(1));if(tasks.length)continue;
  const e=check(await db.from('checklist_executions').select('id,status').eq('work_order_id',w.id).eq('template_id',template).eq('is_current',true).maybeSingle());
  if(!e||e.status!=='draft')continue;
  const answers=check(await db.from('checklist_answers').select('item_id,answer,notes,measured_value').eq('execution_id',e.id));
  const links=check(await db.from('checklist_item_photos').select('item_id').eq('execution_id',e.id));
  result[w.id]={execution:e.id,template,items,photoItems:[...new Set(links.map(link=>link.item_id))],answers:Object.fromEntries(answers.map(a=>[a.item_id,a])),pending:{}};
 }
 return result;
}
