import {supabase} from './supabase.js';
import {compressPhoto, readPhotos, uploadPhoto} from './topic-photo.js';
const $=id=>document.getElementById(id), bucket=supabase.storage.from('work-order-photos');
const types={before:'Antes',during:'Durante',after:'Depois'};
let order,profile,blob,uploadDraft,previewUrl,busy=false,selection=0,editable=false;
function check(r){if(r.error)throw r.error;return r.data;}
function message(s,error=false){$('message').textContent=s;$('message').style.color=error?'#a82b36':'#16803c';}
function controls(){for(const e of $('upload').elements)e.disabled=busy||!editable;$('send').disabled=busy||!editable||!blob;$('refresh').disabled=busy;for(const id of ['type','caption'])$(id).disabled=busy||!editable||!!uploadDraft;for(const e of $('gallery').querySelectorAll('button'))e.disabled=busy;}
function reset(){blob=null;uploadDraft=null;selection++;if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;$('preview').hidden=true;$('preview').removeAttribute('src');$('camera').value='';$('file').value='';$('size').textContent='';controls();}
for(const id of ['camera','file'])$(id).addEventListener('change',async()=>{const file=$(id).files[0];reset();if(!file)return;const token=selection;try{message('Preparando imagem...');const b=await compressPhoto(file);if(token!==selection)return;blob=b;previewUrl=URL.createObjectURL(b);$('preview').src=previewUrl;$('preview').hidden=false;$('size').textContent=`JPEG • ${Math.ceil(b.size/1024)} KB`;message('Imagem pronta para envio.');}catch(e){if(token===selection)message(e.message,true);}finally{controls();}});
async function refreshOrder(){order=check(await supabase.from('work_orders').select('id,os_number,title,status,maintenance_type,organization_id,technician_id,started_at,completed_at,customer_id,equipment_id').eq('id',order.id).eq('organization_id',profile.organization_id).eq('technician_id',profile.id).single());editable=order.status==='in_progress'&&!!order.started_at&&!order.completed_at;$('status').textContent=editable?'Status: Em execução':'Somente leitura — '+order.status;$('editor').hidden=!editable;controls();}
async function gallery(){const rows=await readPhotos(()=>supabase.from('work_order_photos').select('id,photo_type,storage_path,caption,created_at,technician_id').eq('work_order_id',order.id).is('deleted_at',null).order('created_at',{ascending:false}).order('id'));if(order.maintenance_type==='corrective')rows.sort((a,b)=>Object.keys(types).indexOf(a.photo_type)-Object.keys(types).indexOf(b.photo_type));$('gallery').replaceChildren();if(!rows.length){$('gallery').textContent='Nenhuma fotografia registrada.';return;}for(const f of rows){const card=document.createElement('article');card.className='photo';const title=document.createElement('strong');title.textContent=types[f.photo_type]||f.photo_type;card.append(title);const signed=await bucket.createSignedUrl(f.storage_path,120);if(!signed.error){const img=document.createElement('img');img.src=signed.data.signedUrl;img.alt='Evidência '+title.textContent;card.append(img);}else{const p=document.createElement('p');p.textContent='Imagem indisponível. Atualize a galeria.';card.append(p);}const caption=document.createElement('p');caption.textContent=f.caption||'Sem legenda';card.append(caption);const date=document.createElement('small');date.textContent=new Date(f.created_at).toLocaleString('pt-BR');card.append(date);if(editable&&f.technician_id===profile.id){const b=document.createElement('button');b.className='danger';b.textContent='Excluir fotografia';b.onclick=()=>remove(f);card.append(b);}$('gallery').append(card);}controls();}
async function remove(f){if(busy)return;const reason=prompt('Justificativa da exclusão (até 500 caracteres):');if(!reason?.trim()||reason.length>500)return;busy=true;controls();try{await refreshOrder();if(!editable)throw Error('Atendimento não está em execução.');check(await supabase.rpc('delete_work_order_photo',{p_photo_id:f.id,p_reason:reason.trim()}));message('Fotografia excluída logicamente.');await gallery();}catch(e){message(e.message,true);}finally{busy=false;controls();}}
$('upload').addEventListener('submit',async event=>{
 event.preventDefault();
 if(busy||!blob||!editable)return;
 busy=true;controls();let registered=false;
 try{
  await refreshOrder();
  if(!editable)throw Error('Atendimento não está em execução.');
  const type=$('type').value;
  if(!Object.hasOwn(types,type))throw Error('Etapa inválida.');
  uploadDraft??={type,caption:$('caption').value.trim()||null,path:`${order.organization_id}/${order.id}/${type}/${crypto.randomUUID()}.jpg`};
  const draft=uploadDraft;
  const existing=check(await supabase.from('work_order_photos').select('id,deleted_at,technician_id')
   .eq('work_order_id',order.id).eq('storage_path',draft.path).maybeSingle());
  if(existing){
   if(existing.deleted_at||existing.technician_id!==profile.id)throw Error('Registro anterior indisponível.');
  }else{
   message('Enviando fotografia...');
   await uploadPhoto(bucket,draft.path,blob);
   check(await supabase.rpc('register_work_order_photo',{
    p_work_order_id:order.id,p_photo_type:draft.type,p_storage_path:draft.path,p_caption:draft.caption
   }));
  }
  registered=true;reset();$('caption').value='';
  message('Fotografia registrada.');await gallery();
 }catch(error){
  message((registered?'Fotografia registrada. Atualize a galeria. ':'Envio não confirmado. Selecione Enviar fotografia para tentar novamente. ')+error.message,true);
 }finally{busy=false;controls();}
});
$('refresh').onclick=async()=>{if(busy)return;busy=true;controls();try{await refreshOrder();await gallery();message('Galeria atualizada.');}catch(e){message(e.message,true);}finally{busy=false;controls();}};
window.addEventListener('beforeunload',e=>{if(busy||blob){e.preventDefault();e.returnValue='';}});
async function init(){const {data,error}=await supabase.auth.getUser();if(error||!data.user){location.replace('./login.html');return;}profile=check(await supabase.from('profiles').select('id,role,organization_id').eq('id',data.user.id).single());if(profile.role!=='technician')throw Error('Página exclusiva para técnicos.');const id=new URLSearchParams(location.search).get('id');if(!id||!/^[0-9a-f-]{36}$/i.test(id))throw Error('OS inválida.');order={id};await refreshOrder();$('back').href=(new URLSearchParams(location.search).get('preventiva')==='1'?'./execucao_preventiva.html?id=':'./atendimento.html?id=')+encodeURIComponent(id);$('number').textContent='OS-'+String(order.os_number).padStart(6,'0');$('title').textContent=order.title;const c=check(await supabase.from('customers').select('name').eq('id',order.customer_id).maybeSingle());$('customer').textContent='Cliente: '+(c?.name||'Não informado');const eq=order.equipment_id?check(await supabase.from('equipment').select('name,tag').eq('id',order.equipment_id).maybeSingle()):null;$('equipment').textContent='Equipamento: '+(eq?.name||'Não informado')+(eq?.tag?' • TAG: '+eq.tag:'');$('details').hidden=false;$('photos').hidden=false;await gallery();message(editable?'Selecione uma fotografia.':'Consulta de fotografias.');}
init().catch(e=>{editable=false;$('editor').hidden=true;controls();message('Erro ao carregar: '+e.message,true);});
