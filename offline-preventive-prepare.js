export async function preparePreventives(db,orders,old){
 const result={...old};
 for(const w of orders.filter(w=>w.status==='in_progress'&&w.maintenance_type!=='corrective')){
  if(Object.keys(result[w.id]?.pending||{}).length)continue;
  const r=await db.from('work_order_preventive_tasks').select('id,position,title,description,required,status,response_type,response_options,measurement_unit,requires_justification,photo_condition,answer,measured_value,notes,justification,updated_at').eq('work_order_id',w.id).order('position');
  if(r.error)throw r.error;
  if(!r.data.length){delete result[w.id];continue;}
  const links=await db.from('work_order_preventive_task_photos').select('preventive_task_id').in('preventive_task_id',r.data.map(task=>task.id));
  if(links.error)throw links.error;
  result[w.id]={tasks:r.data,photoTasks:[...new Set(links.data.map(link=>link.preventive_task_id))],pending:{}};
 }
 return result;
}
