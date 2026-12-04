const KEY='atma-v146-local';
const $=id=>document.getElementById(id);
const fields=['diagnosis','service','materials','recommendations'];
const read=()=>JSON.parse(localStorage.getItem(KEY)||'null');
const write=x=>localStorage.setItem(KEY,JSON.stringify(x));
const status=t=>$('status').textContent=t;
function state(){const x=read();if(!x||!x.owner||Date.now()-x.verified>86400000)throw Error('Preparação offline ausente ou expirada. Volte ao portal com internet.');return x;}
function load(){const x=state();const d=x.drafts[$('order').value]||{};for(const f of fields)$(f).value=d[f]||'';$('condition').value=d.condition||'pending';$('form').hidden=!$('order').value;}
try{const x=state();for(const w of x.orders){const o=document.createElement('option');o.value=w.id;o.textContent='OS-'+w.os_number+' — '+w.title;$('order').append(o);}load();status('Última validação online: '+new Date(x.verified).toLocaleString('pt-BR')+'. '+(x.orders.length?'Selecione uma OS.':'Nenhuma OS em execução preparada.'));}catch(e){status(e.message);}
$('order').onchange=()=>{try{load();}catch(e){status(e.message);}};
$('form').onsubmit=e=>{e.preventDefault();try{const x=state(),id=$('order').value;if(!x.orders.some(w=>w.id===id))throw Error('OS indisponível');x.drafts[id]=Object.fromEntries(fields.map(f=>[f,$(f).value]));x.drafts[id].condition=$('condition').value;write(x);status('Rascunho salvo neste dispositivo.');sync();}catch(e){status('Não salvo: '+e.message);}};
$('copy').onclick=async()=>{try{state();await navigator.clipboard.writeText(fields.map(f=>({diagnosis:'Diagnóstico',service:'Serviço',materials:'Materiais',recommendations:'Recomendações'}[f])+': '+$(f).value).join('\n\n'));status('Texto copiado. Confira e transfira ao relatório online.');}catch(e){status(e.message);}};
$('remove').onclick=()=>{try{if(!confirm('Excluir rascunho local desta OS?'))return;const x=state();delete x.drafts[$('order').value];write(x);load();status('Rascunho excluído.');}catch(e){status(e.message);}};

let busy=false;
async function sync(){
 if(busy||!navigator.onLine)return;busy=true;
 try{const x=state();const {supabase}=await import('./supabase.js');const u=await supabase.auth.getUser();if(u.error||!u.data.user)throw Error('Entre novamente para sincronizar.');const p=await supabase.from('profiles').select('id,organization_id,role').eq('id',u.data.user.id).single();if(p.error||p.data.role!=='technician'||x.owner!==p.data.organization_id+':'+p.data.id)throw Error('Conta diferente da preparação offline.');let ok=0,fail=0;
 for(const [id,d] of Object.entries(x.drafts)){try{if(!x.orders.some(w=>w.id===id))throw Error('OS não preparada');const current=read();if(current?.owner!==x.owner||JSON.stringify(current.drafts[id])!==JSON.stringify(d))continue;const r=await supabase.rpc('atma_sync_new_report',{p_work_order_id:id,p_diagnosis:d.diagnosis||'',p_service_description:d.service||'',p_materials_used:d.materials||'',p_recommendations:d.recommendations||'',p_equipment_condition:d.condition||'pending'});if(r.error||r.data!=='saved')throw Error(r.error?.message||'Relatório existente: conflito');const latest=read();if(latest?.owner===x.owner&&JSON.stringify(latest.drafts[id])===JSON.stringify(d)){delete latest.drafts[id];write(latest);}ok++;}catch(e){fail++;console.warn('Sincronização pendente',e.message);}}
 $('sync-status').textContent=`Enviados: ${ok}. Pendentes ou conflitos: ${fail}. Confira os relatórios no portal antes de editar novamente.`;
 }catch(e){$('sync-status').textContent=e.message;}finally{busy=false;}
}
$('sync-now').onclick=sync;window.addEventListener('online',sync);sync();
