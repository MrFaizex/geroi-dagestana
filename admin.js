(()=>{
 const $=s=>document.querySelector(s), status=$('#adminStatus'); let db=null, channel=null, busy=false;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const labels={pending:'На проверке',approved:'Опубликовано',rejected:'Отклонено'};
 if(!window.dagSupabaseReady()){status.textContent='Сначала заполни URL и publishable/anon key в supabase-config.js, затем выполни SQL из supabase/migrations/001_initial_schema.sql.';$('#loginForm').querySelector('button').disabled=true;return;}
 db=window.dagCreateSupabase();
 async function isAdmin(){const {data:{user}}=await db.auth.getUser();if(!user)return false;const {data,error}=await db.rpc('is_site_admin');return !error&&data===true}
 async function load(){
   if(!(await isAdmin())){status.textContent='У этой учётной записи нет прав администратора.';$('#queuePanel').hidden=true;return}
   $('#queuePanel').hidden=false;$('#logoutBtn').hidden=false;$('#loginForm').hidden=true;status.textContent='Вход выполнен. Заявки синхронизируются.';
   const {data,error}=await db.from('biography_submissions').select('*').order('created_at',{ascending:false});
   if(error){status.textContent='Ошибка загрузки: '+error.message;return}
   render(data||[]);
   if(channel)await db.removeChannel(channel);
   channel=db.channel('admin-submissions').on('postgres_changes',{event:'*',schema:'public',table:'biography_submissions'},()=>load()).subscribe();
 }
 function render(rows){
   $('#adminQueue').innerHTML=rows.length?rows.map(x=>`<article class="admin-item" data-id="${esc(x.id)}" data-photo="${esc(x.photo_path||'')}">
     <div class="admin-item-head"><h3>${esc(x.name)}</h3><span class="admin-status-tag status-${esc(x.status)}">${esc(labels[x.status]||x.status)}</span></div>
     <small>${esc(x.region)} · ${esc(x.place)} · ${new Date(x.created_at).toLocaleString('ru-RU')}</small>
     <p>${esc(x.bio)}</p>
     ${x.source_url?`<p><a href="${esc(x.source_url)}" target="_blank" rel="noopener">Проверить источник ↗</a></p>`:''}
     ${x.photo_path?`<p><img src="${db.storage.from('biography-photos').getPublicUrl(x.photo_path).data.publicUrl}" alt="Фото к заявке"></p>`:''}
     <div class="admin-actions">
       ${x.status==='pending'?`<input aria-label="Широта" placeholder="Широта" type="number" step="any" class="lat"><input aria-label="Долгота" placeholder="Долгота" type="number" step="any" class="lon"><button class="btn primary" data-action="approved">Одобрить</button><button class="btn ghost" data-action="rejected">Отклонить</button>`:''}
       ${x.status==='rejected'?`<button class="btn ghost" data-action="pending">Вернуть в очередь</button>`:''}
       <button class="btn danger" data-action="delete">Удалить публикацию</button>
     </div>
   </article>`).join(''):'<p class="admin-note">Заявок пока нет.</p>';
 }
 $('#loginForm').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);status.textContent='Проверяем учётную запись…';const {error}=await db.auth.signInWithPassword({email:f.get('email'),password:f.get('password')});if(error){status.textContent='Не удалось войти: '+error.message;return}await load()});
 $('#adminQueue').addEventListener('click',async e=>{
   const b=e.target.closest('[data-action]');if(!b||busy)return;
   const card=b.closest('[data-id]');if(!card)return;
   const action=b.dataset.action, id=card.dataset.id;
   if(action==='delete'){
     if(!confirm('Удалить эту биографию без возможности восстановления?'))return;
     busy=true;b.disabled=true;status.textContent='Удаляем запись…';
     const photoPath=card.dataset.photo;
     const {error}=await db.from('biography_submissions').delete().eq('id',id);
     if(error){status.textContent='Не удалось удалить запись: '+error.message;b.disabled=false;busy=false;return}
     if(photoPath){const {error:photoError}=await db.storage.from('biography-photos').remove([photoPath]);if(photoError)status.textContent='Запись удалена, но фотографию не удалось удалить из хранилища: '+photoError.message;else status.textContent='Биография удалена.'}
     else status.textContent='Биография удалена.';
     busy=false;await load();return;
   }
   const patch={status:action,reviewed_at:new Date().toISOString()};
   if(action==='approved'){
     const lat=card.querySelector('.lat').value,lon=card.querySelector('.lon').value;
     if((lat&&!lon)||(!lat&&lon)){status.textContent='Заполни обе координаты или оставь оба поля пустыми.';return}
     if(lat){const nlat=Number(lat),nlon=Number(lon);if(!Number.isFinite(nlat)||!Number.isFinite(nlon)||nlat < -90||nlat > 90||nlon < -180||nlon > 180){status.textContent='Координаты вне допустимого диапазона.';return}patch.latitude=nlat;patch.longitude=nlon}
     else {patch.latitude=null;patch.longitude=null}
   }
   const {data:{user}}=await db.auth.getUser();patch.reviewed_by=user?.id||null;
   const {error}=await db.from('biography_submissions').update(patch).eq('id',id);
   status.textContent=error?'Ошибка модерации: '+error.message:'Статус заявки обновлён.';
   if(!error)await load();
 });
 $('#logoutBtn').addEventListener('click',async()=>{await db.auth.signOut();location.reload()});
 db.auth.getSession().then(({data})=>data.session?load():null);
})();