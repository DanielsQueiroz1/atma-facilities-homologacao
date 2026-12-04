const KEY='atma-v146-local';
const $=id=>document.getElementById(id);
const fields=['diagnosis','service','materials','recommendations'];
const read=()=>JSON.parse(localStorage.getItem(KEY)||'null');
const write=x=>localStorage.setItem(KEY,JSON.stringify(x));
const status=t=>$('status').textContent=t;
function state(){const x=read();if(!x||!x.owner||Date.now()-x.verified>86400000)throw Error('Preparação offline ausente ou expirada. Volte ao portal com internet.');return x;}
function load(){const x=state();const d=x.drafts[$('order').value]||{};for(const f of fields)$(f).value=d[f]||'';$('form').hidden=!$('order').value;}
try{const x=state();for(const w of x.orders){const o=document.createElement('option');o.value=w.id;o.textContent='OS-'+w.os_number+' — '+w.title;$('order').append(o);}load();status('Última validação online: '+new Date(x.verified).toLocaleString('pt-BR')+'. '+(x.orders.length?'Selecione uma OS.':'Nenhuma OS em execução preparada.'));}catch(e){status(e.message);}
$('order').onchange=()=>{try{load();}catch(e){status(e.message);}};
$('form').onsubmit=e=>{e.preventDefault();try{const x=state(),id=$('order').value;if(!x.orders.some(w=>w.id===id))throw Error('OS indisponível');x.drafts[id]=Object.fromEntries(fields.map(f=>[f,$(f).value]));write(x);status('Rascunho salvo somente neste dispositivo.');}catch(e){status('Não salvo: '+e.message);}};
$('copy').onclick=async()=>{try{state();await navigator.clipboard.writeText(fields.map(f=>({diagnosis:'Diagnóstico',service:'Serviço',materials:'Materiais',recommendations:'Recomendações'}[f])+': '+$(f).value).join('\n\n'));status('Texto copiado. Confira e transfira ao relatório online.');}catch(e){status(e.message);}};
$('remove').onclick=()=>{try{if(!confirm('Excluir rascunho local desta OS?'))return;const x=state();delete x.drafts[$('order').value];write(x);load();status('Rascunho excluído.');}catch(e){status(e.message);}};
