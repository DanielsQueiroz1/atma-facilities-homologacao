export async function preparePreventives(db,orders,old){
 const result={...old};
 for(const w of orders.filter(w=>w.status==='in_progress')){
  if(Object.keys(result[w.id]?.pending||{}).length)continue;
  const r=await db.from('work_order_preventive_tasks').select('id,position,title,description,required,status,response_type,response_options,measurement_unit,requires_justification,answer,measured_value,notes,justification,updated_at').eq('work_order_id',w.id).order('position');
  if(r.error)throw r.error;
  if(r.data.length)result[w.id]={tasks:r.data,pending:{}};else delete result[w.id];
 }
 return result;
}
