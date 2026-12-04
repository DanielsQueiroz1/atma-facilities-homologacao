// ATMA V14.7B — authenticated inbox, no local persistence.
export function mountNotifications(supabase, profile) {
 if (!['manager','technician'].includes(profile.role)) return;
 const host=document.getElementById('atma-notification-host'); if(!host||host.dataset.mounted)return; host.dataset.mounted='1';
 const root=host.attachShadow({mode:'open'});
 root.innerHTML=`<style>:host{display:inline-block;font:14px Arial,sans-serif;color:#263445}button{font:inherit;cursor:pointer;border:1px solid #bac9d6;border-radius:8px;padding:10px;background:white;color:#142d45}button:disabled{opacity:.5}dialog{width:min(92vw,480px);max-height:80vh;overflow:auto;border:1px solid #bac9d6;border-radius:12px;padding:18px;color:#263445;background:white}dialog::backdrop{background:#142d4577}.bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}h2{margin:0 0 12px}article{border-bottom:1px solid #dce4ec;padding:12px 0;overflow-wrap:anywhere}article p{margin:0 0 8px}small{display:block;color:#526477;margin-bottom:8px}.unread{border-left:4px solid #285b80;padding-left:10px}#status{font-size:13px}</style><button id="bell" aria-label="Notificações" aria-haspopup="dialog">🔔 <span id="count">…</span></button><dialog aria-labelledby="heading"><h2 id="heading">Notificações</h2><div class="bar"><button id="all">Marcar todas como lidas</button><button id="refresh">Atualizar</button><button id="close">Fechar</button></div><p id="status" role="status"></p><div id="list"></div><button id="more" hidden>Carregar mais</button></dialog>`;
 const $=id=>root.getElementById(id), dialog=root.querySelector('dialog');
 let limit=30, active=true, generation=0, busy=false, timer, channel, subscription;
 const scoped=()=>supabase.from('atma_notifications').select('id,message,created_at,read_at,work_order_id').eq('recipient_id',profile.id).eq('organization_id',profile.organization_id);
 async function refresh(){if(!active)return;const g=++generation;try{
 const [rows,count]=await Promise.all([scoped().order('created_at',{ascending:false}).order('id',{ascending:false}).limit(limit),supabase.from('atma_notifications').select('id',{count:'exact',head:true}).eq('recipient_id',profile.id).eq('organization_id',profile.organization_id).is('read_at',null)]);
 if(!active||g!==generation)return;if(rows.error||count.error)throw rows.error||count.error;
 $('count').textContent=String(count.count??0);$('bell').setAttribute('aria-label',`Notificações: ${count.count??0} não lidas`);$('list').replaceChildren();$('all').disabled=busy||!count.count;$('more').hidden=rows.data.length<limit||limit>=300;
 $('status').textContent=rows.data.length?'Exibindo até '+limit+' notificações recentes.':'Nenhuma notificação.';
 for(const row of rows.data){const a=document.createElement('article');if(!row.read_at)a.className='unread';const p=document.createElement('p');p.textContent=row.message;const t=document.createElement('small');t.textContent=new Date(row.created_at).toLocaleString('pt-BR')+' · '+(row.read_at?'Lida':'Não lida');a.append(p,t);if(!row.read_at){const b=document.createElement('button');b.textContent='Marcar como lida';b.disabled=busy;b.onclick=()=>mark('atma_mark_notification_read',{p_id:row.id});a.append(b);} $('list').append(a);}
 }catch(e){if(active&&g===generation){$('count').textContent='!';$('status').textContent='Não foi possível atualizar. Verifique a conexão e tente novamente.';}}}
 async function mark(fn,args={}){if(busy||!active)return;busy=true;root.querySelectorAll('article button,#all').forEach(b=>b.disabled=true);let failure=false;try{const r=await supabase.rpc(fn,args);if(r.error||r.data===false)throw r.error||Error('Sem acesso');}catch{failure=true;}finally{busy=false;await refresh();if(failure&&active)$('status').textContent='Não foi possível marcar como lida. Tente novamente.';}}
 $('bell').onclick=()=>{dialog.showModal();refresh();};$('close').onclick=()=>dialog.close();$('refresh').onclick=refresh;$('all').onclick=()=>mark('atma_mark_all_notifications_read');$('more').onclick=()=>{limit=Math.min(300,limit+30);refresh();};
 const visible=()=>{if(!document.hidden)refresh();};window.addEventListener('online',refresh);document.addEventListener('visibilitychange',visible);
 channel=supabase.channel('atma-inbox-'+profile.id).on('postgres_changes',{event:'*',schema:'public',table:'atma_notifications',filter:'recipient_id=eq.'+profile.id},()=>refresh()).subscribe(status=>{if(status==='SUBSCRIBED')refresh();});
 timer=setInterval(visible,30000);
 function stop(){if(!active)return;active=false;clearInterval(timer);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',visible);supabase.removeChannel(channel);subscription?.unsubscribe();if(dialog.open)dialog.close();host.remove();}
 subscription=supabase.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||(session&&session.user.id!==profile.id))setTimeout(stop,0);}).data.subscription;
 refresh();
}
