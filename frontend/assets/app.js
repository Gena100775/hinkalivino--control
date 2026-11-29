
const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={owner:'Владелец',manager:'Управляющий',chef:'Бренд-шеф',accountant:'Бухгалтер',souschef:'Су-шеф',bar:'Бар',buyer:'Закупщик'};
let token='',user=null,sites=[],products=[],orders=[],tasks=[],currentTab='overview';
const money=n=>Number(n||0).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
async function api(path,method='GET',body){const res=await fetch('/api'+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});let data;try{data=await res.json()}catch{throw Error('Ошибка ответа сервера')}if(!res.ok){if(res.status===401&&token){logout(false)}throw Error(typeof data.detail==='string'?data.detail:'Ошибка '+res.status)}return data}
function flash(message,isError=false){$('flash').innerHTML='<div class="'+(isError?'error':'ok')+'">'+esc(message)+'</div>'}
function logout(request=true){if(request&&token)api('/logout','POST').catch(()=>{});token='';user=null;$('view').replaceChildren();$('app').classList.add('hide');$('identity').classList.add('hide');$('login').classList.remove('hide');$('password').value=''}
$('logout').onclick=()=>logout();$('loginForm').onsubmit=async e=>{e.preventDefault();$('loginError').textContent='';try{const x=await api('/login','POST',{username:$('username').value,password:$('password').value});token=x.token;user=await api('/me');$('login').classList.add('hide');$('app').classList.remove('hide');$('identity').classList.remove('hide');$('who').textContent=user.username; $('role').textContent=labels[user.role]||user.role;await initialize()}catch(err){$('loginError').innerHTML='<div class="error">'+esc(err.message)+'</div>'}};

function showLoginAfterRecovery() {
  $('recoveryForm').reset();
  $('recovery').classList.add('hide');
  $('login').classList.remove('hide');
  $('username').focus();
}

$('openRecovery').onclick = () => {
  $('loginNotice').textContent = '';
  $('loginError').textContent = '';
  $('recoveryStatus').textContent = '';
  $('password').value = '';
  $('login').classList.add('hide');
  $('recovery').classList.remove('hide');
  $('sendRecoveryCode').focus();
};
$('backToLogin').onclick = showLoginAfterRecovery;

$('sendRecoveryCode').onclick = async () => {
  const button = $('sendRecoveryCode');
  button.disabled = true;
  try {
    await api('/password-recovery/request', 'POST', {account: 'owner'});
    $('recoveryStatus').textContent = 'Запрос принят. Проверьте почту и папку «Спам». Если код уже запрашивали, используйте ранее полученный код. Повторная отправка доступна через 15 минут.';
    $('recoveryCode').focus();
  } catch (err) {
    $('recoveryStatus').textContent = err.message;
  } finally {
    button.disabled = false;
  }
};

$('recoveryForm').onsubmit = async event => {
  event.preventDefault();
  const code = $('recoveryCode').value.trim();
  const password = $('recoveryPassword').value;
  const status = $('recoveryStatus');
  if (!/^[A-Za-z0-9_-]{43}$/.test(code)) {
    status.textContent = 'Скопируйте код из письма целиком.';
    return;
  }
  if (password !== $('repeatRecoveryPassword').value) {
    status.textContent = 'Пароли не совпадают.';
    return;
  }

  const button = $('resetPassword');
  button.disabled = true;
  $('backToLogin').disabled = true;
  try {
    await api('/password-recovery/confirm', 'POST', {code, new_password: password});
    $('username').value = 'owner';
    showLoginAfterRecovery();
    $('loginNotice').textContent = 'Пароль изменён. Войдите с новым паролем.';
    $('password').focus();
  } catch (err) {
    status.textContent = err.message;
  } finally {
    button.disabled = false;
    $('backToLogin').disabled = false;
  }
};

const chosenSite=()=> $('site').value;
async function initialize(){sites=await api('/sites');products=await api('/products');$('site').innerHTML=sites.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');$('tabs').querySelector('[data-tab="audit"]').classList.toggle('hide',!['owner','manager','accountant'].includes(user.role));$('tabs').querySelector('[data-tab="users"]').classList.toggle('hide',user.role!=='owner');$('tabs').querySelector('[data-tab="orders"]').classList.toggle('hide',user.role==='accountant'||user.role==='bar');$('tabs').querySelector('[data-tab="stock"]').classList.toggle('hide',false);currentTab='overview';activate('overview')}
$('site').onchange=()=>render();$('tabs').onclick=e=>{const b=e.target.closest('button[data-tab]');if(b&&!b.classList.contains('hide'))activate(b.dataset.tab)};
function activate(t){currentTab=t;document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===t));$('flash').innerHTML='';render()}
const productOptions=()=>products.map(p=>`<option value="${p.id}">${esc(p.name)} (${esc(p.channel==='market'?'рынок':'компания')})</option>`).join('');
async function render(){const v=$('view'),site=chosenSite();v.innerHTML='<p class="muted">Загрузка…</p>';try{
if(currentTab==='profile'){v.innerHTML=`<h3>Мой кабинет</h3><p>Логин: <b>${esc(user.username)}</b> · ${esc(labels[user.role])}</p><form id="passwordForm" class="panel"><h3>Сменить пароль</h3><label for="oldPass">Текущий пароль</label><input id="oldPass" type="password" autocomplete="current-password" required><label for="nextPass">Новый пароль (от 16 символов)</label><input id="nextPass" type="password" minlength="16" autocomplete="new-password" required><p><button class="btn">Сменить пароль и выйти</button></p></form>`;$('passwordForm').onsubmit=async e=>{e.preventDefault();try{await api('/me/password','POST',{current_password:$('oldPass').value,new_password:$('nextPass').value});logout(false)}catch(err){flash(err.message,true)}}}
else if(currentTab==='overview'){const [stock,o,t]=await Promise.all([api('/stock/'+site),api('/orders?site='+site),api('/tasks')]);const own=t.filter(x=>x.site===site);const open=o.filter(x=>x.status!=='received');v.innerHTML=`<h3>Операционная сводка · ${esc(sites.find(x=>x.id===site)?.name)}</h3><div class="grid"><div class="metric">Товарных позиций<b>${stock.length}</b></div><div class="metric">Незавершённых закупок<b>${open.length}</b></div><div class="metric">Открытых задач<b>${own.filter(x=>!x.done).length}</b></div><div class="metric">Оценка остатков по справочным ценам<b>${money(stock.reduce((s,x)=>s+x.qty*x.reference_price,0))}</b></div></div><p class="muted">Показатели рассчитаны из тестовой базы. Это не финансовая отчётность.</p>`}
else if(currentTab==='orders'){orders=await api('/orders?site='+site);v.innerHTML=`<h3>Закупки</h3><form id="orderForm" class="panel"><div class="formgrid"><div><label>Товар</label><select id="prod">${productOptions()}</select></div><div><label>Количество</label><input id="qty" type="number" min="0.001" step="any" required></div><div><label>Плановая цена, ₽</label><input id="price" type="number" min="0" step="any" required></div></div><p><button class="btn">Создать заявку</button></p></form><h3>Заявки ресторана</h3>${orders.length?orders.map(o=>`<div class="entry row between"><div><b>№${o.id} · ${esc(o.name)}</b><div class="muted">${o.qty} ${esc(o.unit)} × ${money(o.unit_price)} · ${esc(o.channel==='market'?'Рынок':'Компания')}</div></div><div class="row"><span class="pill">${esc(({draft:'Черновик',sent:'Отправлена',delivered:'Доставлена',received:'Принята'})[o.status]||o.status)}</span>${o.status!=='received'?`<button class="btn alt" data-advance="${o.id}">Следующий этап</button>`:''}</div></div>`).join(''):'<p class="muted">Пока нет заявок.</p>'}`;$('prod').onchange=()=>{$('price').value=products.find(p=>p.id===Number($('prod').value))?.reference_price??0};$('prod').onchange();$('orderForm').onsubmit=async e=>{e.preventDefault();try{await api('/orders','POST',{site,product_id:Number($('prod').value),qty:Number($('qty').value),unit_price:Number($('price').value)});await render();flash('Заявка создана')}catch(err){flash(err.message,true)}};v.querySelectorAll('[data-advance]').forEach(b=>b.onclick=async()=>{try{await api('/orders/'+b.dataset.advance+'/advance','POST');await render();flash('Статус обновлён')}catch(err){flash(err.message,true)}})}
else if(currentTab==='stock'){const rows=await api('/stock/'+site);v.innerHTML=`<h3>Остатки на складе</h3><div class="scroll"><table><thead><tr><th>Товар</th><th>Остаток</th><th>Справочная цена</th></tr></thead><tbody>${rows.map(p=>`<tr><td>${esc(p.name)}</td><td>${p.qty} ${esc(p.unit)}</td><td>${money(p.reference_price)}</td></tr>`).join('')}</tbody></table></div>${['owner','manager','chef','souschef'].includes(user.role)?`<form id="inventoryForm" class="panel"><h3>Инвентаризация</h3><div class="formgrid"><div><label>Товар</label><select id="invProduct">${productOptions()}</select></div><div><label>Фактическое количество</label><input id="counted" type="number" min="0" step="any" required></div></div><p><button class="btn">Зафиксировать пересчёт</button></p></form>`:''}`;if($('inventoryForm'))$('inventoryForm').onsubmit=async e=>{e.preventDefault();if(!confirm('Подтвердить корректировку складского остатка?'))return;try{await api('/inventory','POST',{site,product_id:Number($('invProduct').value),counted:Number($('counted').value)});await render();flash('Инвентаризация проведена')}catch(err){flash(err.message,true)}}}
else if(currentTab==='tasks'){tasks=(await api('/tasks')).filter(t=>t.site===site);v.innerHTML=`<h3>Задачи</h3><form id="taskForm" class="panel"><label>Новая задача</label><input id="taskTitle" minlength="2" required placeholder="Что необходимо сделать?"><label>Кому назначить</label><select id="taskRole">${Object.entries(labels).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select><p><button class="btn">Добавить задачу</button></p></form>${tasks.map(t=>`<div class="entry row between"><div><b>${esc(t.title)}</b><div class="muted">Ответственный: ${esc(labels[t.assignee_role]||t.assignee_role)}</div></div><button class="btn alt" data-toggle="${t.id}">${t.done?'✓ Выполнено':'Отметить выполненной'}</button></div>`).join('')||'<p class="muted">Задач нет.</p>'}`;$('taskForm').onsubmit=async e=>{e.preventDefault();try{await api('/tasks','POST',{site,title:$('taskTitle').value,assignee_role:$('taskRole').value});await render();flash('Задача добавлена')}catch(err){flash(err.message,true)}};v.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=async()=>{try{await api('/tasks/'+b.dataset.toggle+'/toggle','POST');await render()}catch(err){flash(err.message,true)}})}
else if(currentTab==='audit'){const data=await api('/audit');v.innerHTML='<h3>Последние события</h3>'+data.map(x=>`<div class="entry"><b>${esc(x.action)}</b><div class="muted">${esc(new Date(x.created*1000).toLocaleString('ru-RU'))} · пользователь #${x.actor??'—'}</div></div>`).join('')}
else if(currentTab==='users'){const staff=await api('/users');v.innerHTML=`<h3>Учётные записи</h3>${staff.map(x=>`<div class="entry row between"><span>${esc(x.username)} · ${esc(labels[x.role])} · ${x.active?'Активен':'Отключён'}</span>${x.username!==user.username?`<button class="btn alt" data-user="${x.id}" data-active="${!x.active}">${x.active?'Отключить':'Включить'}</button>`:''}</div>`).join('')}<h3>Добавить сотрудника</h3><p class="muted">Создание учётных записей доступно только владельцу.</p><form id="userForm"><div class="formgrid"><div><label>Логин</label><input id="newUsername" minlength="3" required></div><div><label>Пароль (от 16 символов)</label><input id="newPassword" type="password" minlength="16" autocomplete="new-password" required></div><div><label>Роль</label><select id="newRole">${Object.entries(labels).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></div><div><label>Ресторан для су-шефа/бара</label><select id="newSite"><option value="">Вся сеть</option>${sites.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></div></div><p><button class="btn">Создать пользователя</button></p></form>`;v.querySelectorAll('[data-user]').forEach(b=>b.onclick=async()=>{try{await api('/users/'+b.dataset.user+'/active','POST',{active:b.dataset.active==='true'});await render()}catch(err){flash(err.message,true)}});$('userForm').onsubmit=async e=>{e.preventDefault();try{await api('/users','POST',{username:$('newUsername').value,password:$('newPassword').value,role:$('newRole').value,site:$('newSite').value||null});$('userForm').reset();flash('Пользователь создан')}catch(err){flash(err.message,true)}}}
}catch(err){v.innerHTML='<div class="error">'+esc(err.message)+'</div>'}}
