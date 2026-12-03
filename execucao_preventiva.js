import {supabase} from './supabase.js';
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
function maxPhotos(t){return t?2:0;}
function ownLinks(t){return links.filter(l=>l.preventive_task_id===t?.id);}
function availableTypes(t){const used=new Set(ownLinks(t).map(l=>photos.find(p=>p.id===l.photo_id)?.photo_type));return ['before','after'].filter(type=>!used.has(type));}
function photoAllowed(t){return !!t&&maxPhotos(t)>0&&(t.photo_condition!=='when_performed'||(t.answer==='performed'&&(!dirty||answerInput?.value==='performed')));}
function canAddPhoto(t){return canEdit()&&photoAllowed(t)&&ownLinks(t).length<maxPhotos(t)&&availableTypes(t).length>0;}
function controls(){
 const t=task(),locked=busy||!canEdit(),adding=canAddPhoto(t),retry=!!photoDraft?.attempted;
 for(const el of $('task-form').elements)el.disabled=locked;
 $('save').disabled=locked||!!photoDraft;
 $('complete').disabled=locked||dirty||!!photoDraft||t?.status!=='answered';
 $('link').disabled=locked||!!photoDraft||!adding||!$('photo-choice').value;
 $('photo-choice').disabled=locked||!!photoDraft||!adding;
 for(const el of $('links').querySelectorAll('button[data-edit]'))el.disabled=locked||!!photoDraft;
 for(const el of $('task-list').querySelectorAll('button'))el.disabled=busy;
 $('refresh').disabled=busy;
 $('photo-upload').hidden=!canEdit()||(!adding&&!photoDraft);
 $('take-photo').disabled=$('choose-photo').disabled=locked||!adding||retry;
 $('camera-file').disabled=$('gallery-file').disabled=locked||!adding||retry;
 $('photo-type').disabled=$('photo-caption').disabled=locked||retry;
 const available=availableTypes(t),type=$('photo-type');
 for(const opt of type.options)opt.disabled=!available.includes(opt.value);
 if(!retry&&!available.includes(type.value))type.value=available[0]||'';
 $('send-photo').disabled=locked||!photoDraft||(!adding&&!retry)||!photoAllowed(t);
 $('discard-photo').disabled=busy;
 $('link-controls').hidden=!adding;
 $('photo-hint').textContent=t?.photo_condition==='when_performed'&&!photoAllowed(t)&&canEdit()?'Salve a resposta como Realizada para habilitar a fotografia deste tópico.':canEdit()&&photoAllowed(t)&&!adding?'Limite de fotografias atingido.':!canEdit()?'Fotografias disponíveis para consulta.':'';
}
function clearPhotoDraft(){if(photoDraft?.url)URL.revokeObjectURL(photoDraft.url);photoDraft=null;$('camera-file').value='';$('gallery-file').value='';$('photo-preview').removeAttribute('src');$('photo-draft').hidden=true;$('photo-size').textContent='';$('photo-caption').value='';$('photo-type').value='before';$('send-photo').textContent='Salvar e vincular foto';}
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
 const own=ownLinks(t),used=new Set(links.map(l=>l.photo_id)),conditional=t.photo_condition==='when_performed';
 const min=t.requires_photo?Number(t.min_photos):0;
 $('photo-rule').textContent=`${own.length} vinculada(s) · ${min>0?`mínimo ${min}${conditional?' quando realizada':''}`:'fotografias opcionais'} · máximo ${maxPhotos(t)} (1 Antes + 1 Depois)${t.photo_caption_required?' · legenda obrigatória':''}.`;
 $('photo-caption').required=!!t.photo_caption_required;
 $('links').replaceChildren();
 for(const l of own){
  const f=photos.find(p=>p.id===l.photo_id);if(!f){$('links').append(node('p','Fotografia vinculada indisponível. Atualize os dados.'));continue;}
  const a=node('article');a.append(node('strong',`${labels[f.photo_type]||f.photo_type} — ${f.caption||'Sem legenda'}`));
  const view=node('button','Visualizar foto');view.type='button';view.onclick=async()=>{view.disabled=true;try{const signed=check(await bucket.createSignedUrl(f.storage_path,120));const img=node('img');img.alt='Evidência da atividade';img.src=signed.signedUrl;a.append(img);view.remove();}catch(e){msg('Imagem indisponível: '+e.message,true);view.disabled=false;}};a.append(view);
  if(canEdit()){const b=node('button','Desvincular (não exclui o arquivo)');b.type='button';b.className='secondary';b.dataset.edit='true';b.onclick=()=>{if(photoDraft||busy||!confirm('Desvincular esta fotografia?'))return;mutatePhoto('unlink_preventive_task_photo',{p_preventive_task_id:t.id,p_photo_id:f.id},'Fotografia desvinculada.');};a.append(b);}
  $('links').append(a);
 }
 const choice=$('photo-choice');choice.replaceChildren(option('','Selecione uma fotografia'));
 for(const f of photos.filter(f=>!used.has(f.id)&&availableTypes(t).includes(f.photo_type)&&(!t.photo_caption_required||f.caption?.trim())))choice.append(option(f.id,`${labels[f.photo_type]||f.photo_type} · ${f.caption||'Sem legenda'} · ${new Date(f.created_at).toLocaleString('pt-BR')}`));
 controls();
}
async function refreshEvidence(){
 const [fs,ls]=await Promise.all([supabase.from('work_order_photos').select('id,photo_type,caption,storage_path,created_at').eq('work_order_id',order.id).eq('technician_id',profile.id).is('deleted_at',null).order('created_at',{ascending:false}),supabase.from('work_order_preventive_task_photos').select('preventive_task_id,photo_id').in('preventive_task_id',tasks.map(t=>t.id))]);
 const ps=check(fs),l=check(ls);photos=ps;links=l;renderPhotos();
}
async function mutatePhoto(rpc,payload,success){
 if(busy||!canEdit()||photoDraft)return;
 busy=true;controls();let saved=false;
 try{check(await supabase.rpc(rpc,payload));saved=true;await refreshEvidence();msg(success);}
 catch(e){if(saved)stale=true;msg((saved?'Operação registrada; atualize os dados. ':'Operação não confirmada: ')+e.message,true);}
 finally{busy=false;controls();}
}
async function load(){const id=order.id;const w=check(await supabase.from('work_orders').select('id,os_number,title,status,started_at,completed_at,maintenance_type,organization_id,technician_id,customer_id,equipment_id').eq('id',id).eq('organization_id',profile.organization_id).eq('technician_id',profile.id).single());if(w.maintenance_type!=='preventive')throw Error('OS não preventiva.');const ts=check(await supabase.from('work_order_preventive_tasks').select('*').eq('work_order_id',id).order('position'));if(!ts.length)throw Error('OS sem atividades preventivas programadas.');const [fs,ls]=await Promise.all([supabase.from('work_order_photos').select('id,photo_type,caption,storage_path,created_at').eq('work_order_id',id).eq('technician_id',profile.id).is('deleted_at',null).order('created_at',{ascending:false}),supabase.from('work_order_preventive_task_photos').select('preventive_task_id,photo_id').in('preventive_task_id',ts.map(t=>t.id))]);const ps=check(fs),l=check(ls);const eq=w.equipment_id?check(await supabase.from('equipment').select('tag,name').eq('id',w.equipment_id).maybeSingle()):null;order=w;tasks=ts;photos=ps;links=l;stale=false;dirty=false;if(!task())selected=tasks.find(t=>t.status!=='completed')?.id||tasks[0].id;$('order-title').textContent=`OS-${String(w.os_number).padStart(6,'0')} — ${w.title}`;$('order-detail').textContent=`${eq?.tag||'Sem TAG'} · ${eq?.name||'Sem equipamento'} · ${w.status==='in_progress'?'Em execução':'Somente consulta'}`;$('photos').hidden=!editable();$('summary').hidden=false;render();}
async function mutate(rpc,payload,success){if(busy||!canEdit())return;busy=true;controls();let saved=false;try{check(await supabase.rpc(rpc,payload));saved=true;dirty=false;await load();msg(success);}catch(e){if(saved){stale=true;msg('Operação registrada, mas não foi possível atualizar. Clique em Atualizar dados: '+e.message,true);}else{msg('Operação não confirmada: '+e.message,true);}}finally{busy=false;controls();}}
async function compressPhoto(file){
 if(!file?.type.startsWith('image/')||file.size>30*1024*1024||file.size<=0)throw Error('Selecione uma imagem de até 30 MB.');
 const url=URL.createObjectURL(file);
 try{const img=new Image();img.src=url;await img.decode();let scale=Math.min(1,1600/Math.max(img.width,img.height));const canvas=document.createElement('canvas');
  for(let i=0;i<5;i++){canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));const ctx=canvas.getContext('2d');if(!ctx)throw Error('Não foi possível preparar a imagem.');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);for(const q of [.82,.65,.45]){const b=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',q));if(b&&b.type==='image/jpeg'&&b.size>0&&b.size<=2097152)return b;}scale*=.75;}
  throw Error('Não foi possível comprimir a imagem para até 2 MB.');
 }finally{URL.revokeObjectURL(url);}
}
$('take-photo').onclick=()=>{if(!busy&&canAddPhoto(task())&&discardPhoto())$('camera-file').click();};
$('choose-photo').onclick=()=>{if(!busy&&canAddPhoto(task())&&discardPhoto())$('gallery-file').click();};
for(const id of ['camera-file','gallery-file'])$(id).onchange=async()=>{
 const file=$(id).files?.[0];$(id).value='';if(!file||busy||!canAddPhoto(task()))return;
 const taskId=selected;busy=true;controls();
 try{msg('Preparando fotografia...');const blob=await compressPhoto(file);clearPhotoDraft();photoDraft={taskId,blob,url:URL.createObjectURL(blob),attempted:false,uploaded:false};$('photo-preview').src=photoDraft.url;$('photo-draft').hidden=false;$('photo-size').textContent=`JPEG · ${Math.ceil(blob.size/1024)} KB`;$('photo-caption').placeholder=task()?.photo_caption_required?'Legenda obrigatória':'Legenda opcional';msg('Fotografia pronta. Confira a prévia e salve.');}
 catch(e){msg('Não foi possível preparar a fotografia: '+e.message,true);}
 finally{busy=false;controls();}
};
$('discard-photo').onclick=()=>{if(!busy&&discardPhoto()){clearPhotoDraft();controls();msg('Seleção descartada.');}};
$('photo-upload').onsubmit=async e=>{
 e.preventDefault();const t=task(),d=photoDraft;
 if(busy||!d||d.taskId!==t?.id||!canEdit()||!photoAllowed(t)||(!canAddPhoto(t)&&!d.attempted))return;
 const caption=d.attempted?d.caption:$('photo-caption').value.trim()||null;
 const type=d.attempted?d.type:$('photo-type').value;
 if(t.photo_caption_required&&!caption){msg('Informe a legenda da fotografia.',true);return;}
 if(!['before','after'].includes(type)||(!d.attempted&&!availableTypes(t).includes(type))||caption?.length>500){msg('Dados da fotografia inválidos.',true);return;}
 if(!d.attempted){d.path=`${order.organization_id}/${order.id}/${type}/${crypto.randomUUID()}.jpg`;d.type=type;d.caption=caption;d.attempted=true;}
 busy=true;controls();let saved=false,uploadError=null;
 try{
  if(!d.uploaded){msg('Enviando fotografia...');try{check(await bucket.upload(d.path,d.blob,{contentType:'image/jpeg',upsert:false}));d.uploaded=true;}catch(e){uploadError=e;}}
  // Mesmo caminho em caso de resposta perdida; o RPC confirma se o objeto existe e pertence ao técnico.
  msg('Registrando e vinculando à atividade...');
  const result=check(await supabase.rpc('register_preventive_task_photo',{p_preventive_task_id:t.id,p_photo_type:d.type,p_storage_path:d.path,p_caption:d.caption}));
  if(!result?.success||!result.id)throw Error('Registro e vínculo não confirmados.');
  saved=true;clearPhotoDraft();await refreshEvidence();msg('Fotografia registrada e vinculada a este tópico.');
 }catch(e){
  if(saved){stale=true;msg('Fotografia registrada, mas não foi possível atualizar a lista. Clique em Atualizar dados: '+e.message,true);}
  else{$('send-photo').textContent='Tentar novamente';msg('Registro/vínculo não confirmado: '+e.message+(uploadError?' · Envio: '+uploadError.message:'')+'. Tente novamente sem selecionar outro arquivo. Se desistir, pode ser necessária limpeza administrativa do objeto.',true);}
 }finally{busy=false;controls();}
};
$('task-form').addEventListener('input',()=>{dirty=true;justification();controls();});$('photo-choice').onchange=controls;
$('task-form').onsubmit=e=>{e.preventDefault();const t=task();if(!t||!canEdit()||busy||photoDraft)return;const a=answerInput?.value.trim()||null;const measurement=t.response_type==='measurement';if(measurement&&(a===null||!Number.isFinite(Number(a)))){msg('Informe uma medição válida.',true);return;}if(!measurement&&t.response_type!=='photo'&&!a){msg('Informe a resposta.',true);return;}const j=!$('justification-field').hidden?$('justification').value.trim()||null:null;if(t.requires_justification&&!$('justification-field').hidden&&!j){msg('Informe a justificativa.',true);return;}mutate('save_preventive_task_answer',{p_preventive_task_id:t.id,p_expected_updated_at:t.updated_at,p_answer:measurement||t.response_type==='photo'?null:a,p_measured_value:measurement?Number(a):null,p_notes:$('notes').value.trim()||null,p_justification:j},'Resposta salva. Confira os requisitos e conclua a atividade.');};
$('complete').onclick=()=>{const t=task();if(!t||dirty||photoDraft||t.status!=='answered'||!confirm('Concluir esta atividade? Ela ficará bloqueada para edição.'))return;mutate('complete_preventive_task',{p_preventive_task_id:t.id,p_expected_updated_at:t.updated_at},'Atividade concluída.');};
$('link').onclick=()=>{const t=task(),p=$('photo-choice').value;if(!t||!p||photoDraft||!canAddPhoto(t)||!availableTypes(t).includes(photos.find(f=>f.id===p)?.photo_type))return;mutatePhoto('link_preventive_task_photo',{p_preventive_task_id:t.id,p_photo_id:p},'Fotografia vinculada.');};
$('refresh').onclick=async()=>{if(busy||!discard())return;clearPhotoDraft();busy=true;controls();try{await load();msg('Dados atualizados.');}catch(e){stale=true;msg(e.message,true);}finally{busy=false;controls();}};
async function init(){const {data,error}=await supabase.auth.getUser();if(error||!data?.user){location.replace('./login.html');return;}profile=check(await supabase.from('profiles').select('id,role,organization_id').eq('id',data.user.id).single());if(profile.role!=='technician')throw Error('Página exclusiva para técnicos.');const id=new URLSearchParams(location.search).get('id');if(!id||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))throw Error('OS inválida.');order={id};$('back').href='./atendimento.html?id='+encodeURIComponent(id);$('photos').href='./fotos.html?id='+encodeURIComponent(id)+'&preventiva=1';await load();msg('Selecione uma atividade.');}
init().catch(e=>{stale=true;$('summary').hidden=true;$('task-panel').hidden=true;msg('Erro ao carregar: '+e.message,true);});
