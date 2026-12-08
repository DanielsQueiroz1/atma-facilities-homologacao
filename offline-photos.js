import {compressPhoto, topicStorageType, uploadPhoto} from './topic-photo.js';
const $=id=>document.getElementById(id), key='atma-v146-local';
const read=()=>JSON.parse(localStorage.getItem(key)||'null');
function state(){const x=read();if(!x?.owner||Date.now()-x.verified>86400000)throw Error('Preparação ausente ou expirada.');return x;}
const msg=t=>$('photo-status').textContent=t;
const check=r=>{if(r.error)throw r.error;return r.data;};
const dbp=new Promise((resolve,reject)=>{const r=indexedDB.open('atma-offline-photos',1);r.onupgradeneeded=()=>r.result.createObjectStore('photos',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
async function op(mode,fn){const db=await dbp;return new Promise((resolve,reject)=>{const tx=db.transaction('photos',mode),r=fn(tx.objectStore('photos'));tx.oncomplete=()=>resolve(r.result);tx.onabort=tx.onerror=()=>reject(tx.error||r.error);});}
const all=()=>op('readonly',s=>s.getAll()), put=v=>op('readwrite',s=>s.put(v)), del=id=>op('readwrite',s=>s.delete(id));
let busy=false;
async function render(){try{const x=state(),rows=(await all()).filter(v=>v.owner===x.owner&&v.order===$('order').value);$('photo-list').replaceChildren();for(const v of rows){const p=document.createElement('p');p.textContent=`${v.item||v.task?'Tópico':({before:'Antes',during:'Durante',after:'Depois'}[v.type]||v.type)} — ${v.caption||'Sem legenda'} — ${Math.ceil(v.blob.size/1024)} KB`; if(v.item){const c=x.checklists?.[v.order];p.textContent+=' — Checklist: '+(c?.items.find(i=>i.id===v.item)?.question||v.item);} $('photo-list').append(p);}msg(`${rows.length} fotografia(s) pendente(s) nesta OS.`);}catch(e){msg(e.message);}}
function preparedTopics(x, order){
 const checklist=x.checklists?.[order], preventive=x.preventives?.[order];
 if(checklist){
  return checklist.items.filter(i=>!checklist.photoItems?.includes(i.id))
   .map(i=>({id:i.id,title:i.question,execution:checklist.execution}));
 }
 return (preventive?.tasks||[]).filter(t=>['pending','answered'].includes(t.status)
  &&(t.photo_condition!=='when_performed'||t.answer==='performed')&&!preventive.photoTasks?.includes(t.id))
  .map(t=>({id:t.id,title:t.title,scheduled:true}));
}
$('photo-form').onsubmit=async event=>{
 event.preventDefault();
 if(busy)return;
 busy=true;
 try{
  const x=state(),order=$('order').value,topicId=$('photo-item').value;
  const topic=preparedTopics(x,order).find(t=>t.id===topicId);
  const type=topic?topicStorageType:$('photo-type').value;
  const caption=topic?topic.title.slice(0,500):$('photo-caption').value.trim();
  const file=$('photo-camera').files[0]||$('photo-file').files[0];
  if(!x.orders.some(w=>w.id===order)||!file||!['before','during','after'].includes(type))throw Error('Selecione OS e imagem.');
  if(topicId&&!topic)throw Error('Tópico indisponível.');
  const blob=await compressPhoto(file),latest=state();
  if(latest.owner!==x.owner||$('order').value!==order||(topic&&
    !preparedTopics(latest,order).some(t=>t.id===topic.id&&t.execution===topic.execution)))throw Error('Preparação alterada.');
  if(topic&&(await all()).some(v=>v.owner===x.owner&&v.order===order&&
    (topic.scheduled?v.task===topic.id:v.item===topic.id&&v.execution===topic.execution)))throw Error('Já existe fotografia pendente neste tópico.');
  const id=crypto.randomUUID();
  const target=topic?(topic.scheduled?{task:topic.id}:{item:topic.id,execution:topic.execution}):{};
  await put({id,owner:x.owner,order,type,caption,blob,created:Date.now(),...target,...(topic?{singleTopic:true}:{})});
  $('photo-form').reset();topics();await render();
 }catch(e){msg('Não salvo: '+e.message);}finally{busy=false;}
 sync();
};
async function sync(){if(busy||!navigator.onLine)return;busy=true;try{const x=state(),{supabase:db}=await import('./supabase.js'),u=check(await db.auth.getUser()).user,p=check(await db.from('profiles').select('id,organization_id,role').eq('id',u.id).single());if(p.role!=='technician'||x.owner!==p.organization_id+':'+p.id)throw Error('Conta diferente da preparação.');let ok=0,fail=0;for(const v of (await all()).filter(v=>v.owner===x.owner)){try{if(state().owner!==x.owner)throw Error('Conta alterada');const path=`${p.organization_id}/${v.order}/${v.type}/${v.id}.jpg`;const existing=async()=>check(await db.from('work_order_photos').select('id,storage_path,technician_id,deleted_at').eq('work_order_id',v.order).eq('storage_path',path).maybeSingle());let row=await existing();
 const target=()=>v.task?db.from('work_order_preventive_task_photos').select('photo_id').eq('preventive_task_id',v.task):db.from('checklist_item_photos').select('photo_id').eq('execution_id',v.execution).eq('item_id',v.item);
 if(v.singleTopic){
  const linked=check(await target());
  if(linked.length&&!linked.some(l=>l.photo_id===row?.id))throw Error('Já existe fotografia vinculada a este tópico.');
 }
 if(!row){const w=check(await db.from('work_orders').select('status,technician_id,organization_id,started_at,completed_at').eq('id',v.order).single());if(w.status!=='in_progress'||w.technician_id!==p.id||w.organization_id!==p.organization_id||!w.started_at||w.completed_at)throw Error('OS indisponível');const bucket=db.storage.from('work-order-photos');await uploadPhoto(bucket,path,v.blob);if(state().owner!==x.owner)throw Error('Conta alterada');row=await existing();if(!row){if(v.task)check(await db.rpc('register_preventive_task_photo',{p_preventive_task_id:v.task,p_photo_type:v.type,p_storage_path:path,p_caption:v.caption}));else if(v.item)check(await db.rpc('register_checklist_item_photo',{p_execution_id:v.execution,p_item_id:v.item,p_photo_type:v.type,p_storage_path:path,p_caption:v.caption||null}));else check(await db.rpc('register_work_order_photo',{p_work_order_id:v.order,p_photo_type:v.type,p_storage_path:path,p_caption:v.caption||null}));row=await existing();}}if(!row||row.deleted_at||row.technician_id!==p.id)throw Error('Registro não confirmado');if(v.item){const link=check(await db.from('checklist_item_photos').select('photo_id').eq('execution_id',v.execution).eq('item_id',v.item).eq('photo_id',row.id).maybeSingle());if(!link){check(await db.rpc('link_checklist_item_photo',{p_execution_id:v.execution,p_item_id:v.item,p_photo_id:row.id}));const confirmed=check(await db.from('checklist_item_photos').select('photo_id').eq('execution_id',v.execution).eq('item_id',v.item).eq('photo_id',row.id).maybeSingle());if(!confirmed)throw Error('Vínculo não confirmado');}}if(v.task&&!check(await target().eq('photo_id',row.id).maybeSingle()))throw Error('Vínculo não confirmado');
 if(v.item||v.task){
  const latest=state();
  if(latest.owner!==x.owner)throw Error('Conta alterada');
  const cached=v.task?latest.preventives?.[v.order]:latest.checklists?.[v.order];
  if(cached&&(v.task||cached.execution===v.execution)){
   const field=v.task?'photoTasks':'photoItems';
   cached[field]=[...new Set([...(cached[field]||[]),v.task||v.item])];
   localStorage.setItem(key,JSON.stringify(latest));
  }
 }
 await del(v.id);ok++;}catch(e){fail++;console.warn('Foto pendente',e.message);}}if(ok){topics();await render();}msg(`Fotografias: ${ok} enviadas; ${fail} pendentes. Atualize a galeria online.`);}catch(e){msg(e.message);}finally{busy=false;}}
function updatePhotoFields(){
 const linked=!!$('photo-item').value;
 $('photo-stage-field').hidden=linked;
 $('photo-caption-field').hidden=linked;
}
function topics(){
 const select=$('photo-item');select.replaceChildren(new Option('Fotografia geral da OS',''));
 try{for(const t of preparedTopics(state(),$('order').value))select.add(new Option(t.title,t.id));}catch(e){msg(e.message);}
 updatePhotoFields();
}
$('photo-item').addEventListener('change',updatePhotoFields);
$('order').addEventListener('change',()=>{topics();render();});topics();$('photo-sync').onclick=sync;window.addEventListener('online',sync);render();sync();
