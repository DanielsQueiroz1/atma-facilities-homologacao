import {supabase} from './supabase.js';
import {compressPhoto, photoPicker, readPhotos, topicStorageType, uploadPhoto} from './topic-photo.js';
const $=id=>document.getElementById(id);
const bucket=supabase.storage.from('work-order-photos');
const labels={pending:'Pendente',answered:'Respondida',completed:'Concluída',performed:'Realizada',not_performed:'Não realizada',not_applicable:'Não se aplica',good:'Bom',regular:'Regular',bad:'Ruim',before:'Antes',during:'Durante',after:'Depois'};
let profile,order,tasks=[],photos=[],links=[],selected=null,busy=false,dirty=false,stale=true,answerInput=null,photoDraft=null;
const check=r=>{if(r.error)throw r.error;return r.data;};
function msg(text,error=false){$('message').textContent=text;$('message').style.color=error?'#a82b36':'#16803c';}
function node(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
function option(value,text){const o=node('option',text);o.value=value;return o;}
function task(){return tasks.find(t=>t.id===selected);}
function editable(){return !!order&&order.status==='in_progress'&&!!order.started_at&&!order.completed_at&&!stale;}
function canEdit(){return editable()&&['pending','answered'].includes(task()?.status);}
function ownLinks(t){return links.filter(l=>l.preventive_task_id===t?.id);}
function photoAllowed(t){return !!t&&(t.photo_condition!=='when_performed'||(t.answer==='performed'&&(!dirty||answerInput?.value==='performed')));}
function controls(){
 const locked=busy||!canEdit();
 for(const el of $('task-form').elements)el.disabled=locked;
 $('save').disabled=locked||!!photoDraft;
 $('complete').disabled=locked||dirty||!!photoDraft||task()?.status!=='answered';
 for(const el of $('links').querySelectorAll('button[data-edit]'))el.disabled=locked||!!photoDraft;
 for(const el of $('task-list').querySelectorAll('button'))el.disabled=busy;
 $('refresh').disabled=busy;
 renderPicker();
}
function clearPhotoDraft(){photoDraft=null;}
function discardPhoto(){if(!photoDraft)return true;return confirm(photoDraft.attempted?'Descartar esta seleção? Se o arquivo foi enviado sem registro, poderá precisar de limpeza administrativa.':'Descartar a fotografia ainda não enviada?');}
function discard(){return (!dirty||confirm('Descartar as alterações não salvas desta atividade?'))&&discardPhoto();}
function go(e){if(busy||!discard()){e.preventDefault();return;}dirty=false;clearPhotoDraft();}
$('back').addEventListener('click',go);$('photos').addEventListener('click',go);
window.addEventListener('beforeunload',e=>{if(dirty||busy||photoDraft){e.preventDefault();e.returnValue='';}});
function justification(){const t=task(),a=answerInput?.value;$('justification-field').hidden=!(t?.response_type==='verification'&&['not_performed','not_applicable'].includes(a));}
function renderList(){const req=tasks.filter(t=>t.required),done=req.filter(t=>t.status==='completed').length;$('progress').max=req.length||1;$('progress').value=done;$('progress-text').textContent=`${done}/${req.length} obrigatórias concluídas · ${tasks.filter(t=>t.status==='completed').length}/${tasks.length} atividades no total`;$('task-list').replaceChildren();for(const t of tasks){const b=node('button',`${t.position}. ${t.title} — ${labels[t.status]||t.status}${t.required?'':' (opcional)'}`);b.type='button';b.setAttribute('aria-current',String(t.id===selected));b.onclick=()=>{if(busy||t.id===selected||!discard())return;dirty=false;clearPhotoDraft();selected=t.id;render();};$('task-list').append(b);}}
function render(){renderList();const t=task();$('task-panel').hidden=!t;if(!t)return;$('task-title').textContent=`${t.position}. ${t.title}`;$('task-description').textContent=t.description||'';$('task-status').textContent=`${labels[t.status]||t.status} · ${t.required?'Obrigatória':'Opcional'}${t.status==='completed'?' · edição bloqueada':''}`;
 const field=$('answer-field');field.replaceChildren();answerInput=null;
 if(['verification','condition'].includes(t.response_type)){answerInput=node('select');answerInput.append(option('','Selecione'));const opts=t.response_options;const keys=Array.isArray(opts)?opts.filter(x=>typeof x==='string'):Object.keys(opts||{});for(const key of keys)answerInput.append(option(key,labels[key]||key));answerInput.value=t.answer||'';}
 else if(t.response_type==='measurement'){answerInput=node('input');answerInput.type='number';answerInput.step='any';answerInput.value=t.measured_value??'';}
 else if(t.response_type==='text'){answerInput=node('textarea');answerInput.maxLength=5000;answerInput.value=t.answer||'';}
 if(answerInput){answerInput.id='answer';const label=node('label',t.response_type==='measurement'?`Medição (${t.measurement_unit||'unidade'})`:'Resposta');label.htmlFor='answer';field.append(label,answerInput);}else field.append(node('p','Atividade fotográfica: vincule as evidências antes de salvar.'));
 $('notes').value=t.notes||'';$('justification').value=t.justification||'';justification();
 renderPhotos();}
function renderPhotos(){
 const t=task();if(!t)return;
 $('photo-panel').hidden=false;
 const own=ownLinks(t);
 $('photo-rule').textContent=own.length?'Fotografia vinculada ao tópico.':t.requires_photo?'Este modelo mantém o requisito de evidência configurado no servidor.':'Fotografia opcional.';
 $('links').replaceChildren();
 for(const l of own){
  const f=photos.find(p=>p.id===l.photo_id);if(!f){$('links').append(node('p','Fotografia vinculada indisponível. Atualize os dados.'));continue;}
  const a=node('article');a.append(node('strong',t.title));
  const view=node('button','Visualizar foto');view.type='button';view.onclick=async()=>{view.disabled=true;try{const signed=check(await bucket.createSignedUrl(f.storage_path,120));const img=node('img');img.alt='Evidência da atividade';img.src=signed.signedUrl;a.append(img);view.remove();}catch(e){msg('Imagem indisponível: '+e.message,true);view.disabled=false;}};a.append(view);
  if(canEdit()){const b=node('button','Desvincular (não exclui o arquivo)');b.type='button';b.className='secondary';b.dataset.edit='true';b.onclick=()=>{if(photoDraft||busy||!confirm('Desvincular esta fotografia?'))return;mutatePhoto('unlink_preventive_task_photo',{p_preventive_task_id:t.id,p_photo_id:f.id},'Fotografia desvinculada.');};a.append(b);}
  $('links').append(a);
 }
 controls();
}
function renderPicker(){
 const root=$('photo-picker'), t=task();
 root.replaceChildren();
 $('photo-hint').textContent=canEdit()&&!photoAllowed(t)?'Salve a resposta da atividade para habilitar a fotografia.':'';
 if(busy||!canEdit()||!photoAllowed(t))return;
 if(photoDraft){
  for(const [label,action] of [['Tentar envio novamente',()=>savePhoto()],['Descartar seleção',()=>{if(discardPhoto()){clearPhotoDraft();controls();}}]]){
   const button=node('button',label);button.type='button';button.onclick=action;root.append(button);
  }
  return;
 }
 if(ownLinks(t).length)return;
 root.append(photoPicker({
  photos:photos.filter(f=>!links.some(link=>link.photo_id===f.id)),
  onFile:savePhoto,
  onExisting:id=>mutatePhoto('link_preventive_task_photo',{p_preventive_task_id:t.id,p_photo_id:id},'Fotografia vinculada.',true)
 }));
}
async function refreshEvidence(){
 const [fs,ls]=await Promise.all([readPhotos(()=>supabase.from('work_order_photos').select('id,caption,storage_path').eq('work_order_id',order.id).eq('technician_id',profile.id).is('deleted_at',null).order('id')),supabase.from('work_order_preventive_task_photos').select('preventive_task_id,photo_id').in('preventive_task_id',tasks.map(t=>t.id))]);
 const ps=fs,l=check(ls);photos=ps;links=l;renderPhotos();
}
async function mutatePhoto(rpc,payload,success,adding=false){
 if(busy||!canEdit()||photoDraft)return;
 busy=true;controls();let saved=false;
 try{if(adding){await refreshEvidence();if(ownLinks(task()).length)throw Error('Já existe fotografia vinculada a este tópico.');}check(await supabase.rpc(rpc,payload));saved=true;await refreshEvidence();msg(success);}
 catch(e){if(saved)stale=true;msg((saved?'Operação registrada; atualize os dados. ':'Operação não confirmada: ')+e.message,true);}
 finally{busy=false;controls();}
}
async function load(){const id=order.id;const w=check(await supabase.from('work_orders').select('id,os_number,title,status,started_at,completed_at,maintenance_type,organization_id,technician_id,customer_id,equipment_id').eq('id',id).eq('organization_id',profile.organization_id).eq('technician_id',profile.id).single());if(w.maintenance_type!=='preventive')throw Error('OS não preventiva.');const ts=check(await supabase.from('work_order_preventive_tasks').select('*').eq('work_order_id',id).order('position'));if(!ts.length)throw Error('OS sem atividades preventivas programadas.');const [fs,ls]=await Promise.all([readPhotos(()=>supabase.from('work_order_photos').select('id,caption,storage_path').eq('work_order_id',id).eq('technician_id',profile.id).is('deleted_at',null).order('id')),supabase.from('work_order_preventive_task_photos').select('preventive_task_id,photo_id').in('preventive_task_id',ts.map(t=>t.id))]);const ps=fs,l=check(ls);const eq=w.equipment_id?check(await supabase.from('equipment').select('tag,name').eq('id',w.equipment_id).maybeSingle()):null;order=w;tasks=ts;photos=ps;links=l;stale=false;dirty=false;if(!task())selected=tasks.find(t=>t.status!=='completed')?.id||tasks[0].id;$('order-title').textContent=`OS-${String(w.os_number).padStart(6,'0')} — ${w.title}`;$('order-detail').textContent=`${eq?.tag||'Sem TAG'} · ${eq?.name||'Sem equipamento'} · ${w.status==='in_progress'?'Em execução':'Somente consulta'}`;$('photos').hidden=!editable();$('summary').hidden=false;render();}
async function mutate(rpc,payload,success){if(busy||!canEdit())return;busy=true;controls();let saved=false;try{check(await supabase.rpc(rpc,payload));saved=true;dirty=false;await load();msg(success);}catch(e){if(saved){stale=true;msg('Operação registrada, mas não foi possível atualizar. Clique em Atualizar dados: '+e.message,true);}else{msg('Operação não confirmada: '+e.message,true);}}finally{busy=false;controls();}}
async function savePhoto(file){
 const t=task();
 if(busy||!canEdit()||!photoAllowed(t))return;
 busy=true;controls();
 try{
  if(file){
   const blob=await compressPhoto(file);
   const path=`${order.organization_id}/${order.id}/${topicStorageType}/${crypto.randomUUID()}.jpg`;
   photoDraft={blob,path};
  }
  const draft=photoDraft;
  await refreshEvidence();
  const linked=ownLinks(t);
  if(linked.length){
   if(!photos.some(f=>f.storage_path===draft.path&&linked.some(l=>l.photo_id===f.id)))throw Error('Já existe fotografia vinculada a este tópico.');
  }else{
   await uploadPhoto(bucket,draft.path,draft.blob);
   const result=check(await supabase.rpc('register_preventive_task_photo',{
    p_preventive_task_id:t.id,p_photo_type:topicStorageType,p_storage_path:draft.path,p_caption:t.title.slice(0,500)
   }));
   if(!result?.success||!result.id)throw Error('Registro e vínculo não confirmados.');
  }
  clearPhotoDraft();await refreshEvidence();msg('Fotografia vinculada.');
 }catch(e){msg(e.message,true);}
 finally{busy=false;controls();}
}
$('task-form').addEventListener('input',()=>{dirty=true;justification();controls();});
$('task-form').onsubmit=e=>{e.preventDefault();const t=task();if(!t||!canEdit()||busy||photoDraft)return;const a=answerInput?.value.trim()||null;const measurement=t.response_type==='measurement';if(measurement&&(a===null||!Number.isFinite(Number(a)))){msg('Informe uma medição válida.',true);return;}if(!measurement&&t.response_type!=='photo'&&!a){msg('Informe a resposta.',true);return;}const j=!$('justification-field').hidden?$('justification').value.trim()||null:null;if(t.requires_justification&&!$('justification-field').hidden&&!j){msg('Informe a justificativa.',true);return;}mutate('save_preventive_task_answer',{p_preventive_task_id:t.id,p_expected_updated_at:t.updated_at,p_answer:measurement||t.response_type==='photo'?null:a,p_measured_value:measurement?Number(a):null,p_notes:$('notes').value.trim()||null,p_justification:j},'Resposta salva. Confira os requisitos e conclua a atividade.');};
$('complete').onclick=()=>{const t=task();if(!t||dirty||photoDraft||t.status!=='answered'||!confirm('Concluir esta atividade? Ela ficará bloqueada para edição.'))return;mutate('complete_preventive_task',{p_preventive_task_id:t.id,p_expected_updated_at:t.updated_at},'Atividade concluída.');};
$('refresh').onclick=async()=>{if(busy||!discard())return;clearPhotoDraft();busy=true;controls();try{await load();msg('Dados atualizados.');}catch(e){stale=true;msg(e.message,true);}finally{busy=false;controls();}};
async function init(){const {data,error}=await supabase.auth.getUser();if(error||!data?.user){location.replace('./login.html');return;}profile=check(await supabase.from('profiles').select('id,role,organization_id').eq('id',data.user.id).single());if(profile.role!=='technician')throw Error('Página exclusiva para técnicos.');const id=new URLSearchParams(location.search).get('id');if(!id||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))throw Error('OS inválida.');order={id};$('back').href='./atendimento.html?id='+encodeURIComponent(id);$('photos').href='./fotos.html?id='+encodeURIComponent(id)+'&preventiva=1';await load();msg('Selecione uma atividade.');}
init().catch(e=>{stale=true;$('summary').hidden=true;$('task-panel').hidden=true;msg('Erro ao carregar: '+e.message,true);});
