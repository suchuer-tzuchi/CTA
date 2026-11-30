(()=>{
'use strict';
const{$,money,toast}= window.CTA;
const strokeCollator = new Intl.Collator('zh-Hant-u-co-stroke',{sensitivity: 'variant',numeric: true});
const DEFINITIONS =[
['id','序號'],
['name','名字'],
['member','委員號'],
['charity','慈誠號'],
['paid','已繳次數'],
['times','本次繳交次數'],
['amount','本次會費'],
['action','詳細']
];
const records ={};
let activeKey = '';
let filtered =[];
let currentPage = 1;
const getUnit =() => document.querySelector('input[name="unit"]:checked').value;
const getKey =() =>[$('year').value,$('heqi').value,$('xieli').value,getUnit()].join('|');
function getSet(){
const key = getKey();
if(!records[key]){
records[key] ={rows:[],submitted: false};
}
return records[key];
}
function getHeqiSets(year,heqi){
return Object.keys(records)
.filter(k => k.startsWith(`${year}|${heqi}|`))
.map(k => records[k]);
}
const currentPayments = r =>(r.payments ||[]).filter(p => !p.ledgerDate);
const total = r => currentPayments(r).reduce((sum,p) => sum + p.amount,0);
const sortMembersByUnit =(list,unitType) => window.CTA.sortMembersByUnit(list,unitType);
function getTableState(){
const heqiSets = getHeqiSets($('year').value,$('heqi').value);
if(heqiSets.some(s => s.submitted)) return '待審核';
const set = getSet();
const hasCurrent = set.rows.some(r => currentPayments(r).length > 0);
const hasHistorical = set.rows.some(r => r.payments && r.payments.some(p => p.ledgerDate));
return hasCurrent ? '待修正' :(hasHistorical ? '已列帳' : '未編輯');
}
function sortDropdownByStroke(id){
const select = $(id);
const options = Array.from(select.options);
const placeholder = options.filter(opt => !opt.value);
const choices = options
.filter(opt => opt.value)
.sort((a,b) => strokeCollator.compare(a.textContent.trim(),b.textContent.trim()));
select.replaceChildren(...placeholder,...choices);
select.value = '';
}
const dataReady = fetch('json/data.json?v=346',{cache: 'no-store'})
.then(res => res.json())
.then(list =>{
const entries = Array.isArray(list) ? list :[];
const teamByYearHeqi ={};
entries.forEach(item =>{
if(item.unit === '隊'){
const yh = `${String(item.year || '2026')}|${item.heqi}`;
if(!teamByYearHeqi[yh]) teamByYearHeqi[yh] =[];
teamByYearHeqi[yh].push(...(Array.isArray(item.rows) ? item.rows :[]));
}
});
entries.forEach(item =>{
const y = String(item.year || '2026');
const key =[y,item.heqi,item.xieli,item.unit].join('|');
const rows = Array.isArray(item.rows) ? item.rows :[];
if(item.unit === '組'){
const teamRows = teamByYearHeqi[`${y}|${item.heqi}`] ||[];
rows.forEach(r =>{
if(!r.charity){
const sp = String(r.spouseId || '').trim();
if(sp && sp.includes('/')){
const charityPart = sp.split('/')[1].trim();
if(charityPart && charityPart !== '—'){
r.charity = charityPart;
return;
}
}
if(r.member){
const matched = teamRows.find(t => t.member === r.member && t.charity);
if(matched) r.charity = matched.charity;
}
}
});
}
records[key] ={
rows: sortMembersByUnit(rows,item.unit),
submitted: Boolean(item.submitted)
};
});
})
.catch(err =>{
console.error('讀取 json/data.json 失敗：',err);
$('tbody').innerHTML = '<tr><td colspan="8" class="empty">無法讀取資料 (請使用 Live Server 或伺服器環境開啟)</td></tr>';
});
function modal(name,body,foot = ''){
$('modal-title').textContent = name;
$('modal-content').innerHTML = body;
$('modal-foot').innerHTML = foot;
$('overlay').classList.remove('hidden');
}
function hideModal(){
$('overlay').classList.add('hidden');
}
function withButtonLoading(buttonId,asyncTask){
const btn = $(buttonId);
if(!btn || btn.classList.contains('loading')) return;
btn.classList.add('loading');
btn.disabled = true;
setTimeout(() =>{
try{
asyncTask();
}finally{
btn.classList.remove('loading');
btn.disabled = false;
}
},600);
}
function withTableLoading(asyncTask,delay = 700){
$('table-loading').classList.remove('hidden');
setTimeout(() =>{
try{
asyncTask();
}finally{
$('table-loading').classList.add('hidden');
}
},delay);
}
function setupCustomSelect(triggerId,optionsId,hiddenInputId,textId){
const trigger = $(triggerId);
const options = $(optionsId);
const hidden = $(hiddenInputId);
const text = $(textId);
if(!trigger || !options) return;
trigger.onclick = e =>{
if(trigger.classList.contains('disabled')) return;
e.stopPropagation();
document.querySelectorAll('.elegant-select-options').forEach(el =>{
if(el !== options) el.classList.add('hidden');
});
options.classList.toggle('hidden');
};
options.querySelectorAll('.elegant-option').forEach(opt =>{
opt.onclick = e =>{
e.stopPropagation();
options.querySelectorAll('.elegant-option').forEach(o => o.classList.remove('selected'));
opt.classList.add('selected');
hidden.value = opt.dataset.value;
text.textContent = opt.textContent;
options.classList.add('hidden');
};
});
}
function renderStatusAndSubmit(){
const set = getSet();
const currentState = getTableState();
const pill = $('status-label');
const currentYear = $('year').value;
const currentHeqi = $('heqi').value;
$('section-title').textContent = `${currentYear} 年度｜${currentHeqi} - ${$('xieli').value} (${getUnit()})`;
pill.textContent = currentState;
pill.className = 'pill ' +(
currentState === '待修正' ? 'warning' :
currentState === '待審核' ? 'info' :
currentState === '已列帳' ? 'success' : ''
);
if(currentState === '待審核'){
const targetUrl = `reviewincome.html?year=${encodeURIComponent(currentYear)}&status=pending`;
pill.setAttribute('href',targetUrl);
pill.style.cursor = 'pointer';
pill.title = '點擊前往審核收入明細（待審核）';
pill.onclick =(e) =>{
e.preventDefault();
try{
const heqiSets = getHeqiSets(currentYear,currentHeqi);
let people = 0,teamAmount = 0,groupAmount = 0;
Object.keys(records).forEach(k =>{
if(!k.startsWith(`${currentYear}|${currentHeqi}|`)) return;
const unitType = k.split('|')[3];
const rows = records[k].rows ||[];
rows.forEach(r =>{
const amt = total(r);
if(amt > 0){
people += 1;
if(unitType === '隊') teamAmount += amt;
else if(unitType === '組') groupAmount += amt;
}
});
});
sessionStorage.setItem('cta_pending_sync',JSON.stringify({
year: currentYear,
name: currentHeqi,
people,
teamAmount,
groupAmount,
amount: teamAmount + groupAmount
}));
}catch(_){}
window.location.href = targetUrl;
};
}else{
pill.setAttribute('href','#');
pill.style.cursor = 'default';
pill.removeAttribute('title');
pill.onclick =(e) => e.preventDefault();
}
$('paid-count').textContent = `${set.rows.filter(r => currentPayments(r).length > 0).length} / ${set.rows.length}`;
$('paid-sum').textContent = money(set.rows.reduce((sum,r) => sum + total(r),0));
const canSubmit = currentState === '待修正';
$('submit').disabled = !canSubmit;
$('submit').classList.toggle('hidden',!canSubmit);
}
function renderPagination(totalCount,totalPages){
if(totalCount === 0){
$('pagination').classList.add('hidden');
return;
}
$('pagination').classList.remove('hidden');
$('total-items').textContent = totalCount;
$('total-pages').textContent = totalPages;
$('page-numbers').innerHTML = Array.from({length: totalPages},(_,i) =>{
const page = i + 1;
return `<button class="page-btn ${page === currentPage ? 'active' : ''}" data-page="${page}">${page}</button>`;
}).join('');
document.querySelectorAll('#page-numbers .page-btn').forEach(btn =>{
btn.onclick =() =>{
currentPage = parseInt(btn.dataset.page,10);
render();
};
});
$('page-prev').classList.toggle('disabled',currentPage === 1);
$('page-next').classList.toggle('disabled',currentPage === totalPages);
}
function render(){
const visible = Boolean(activeKey && filtered.length);
$('income-status').classList.toggle('hidden',!visible);
if(visible){
renderStatusAndSubmit();
}else{
$('submit').classList.add('hidden');
}
const itemsPerPage = parseInt($('per-page-select').value,10) || 20;
const isFilterPaid = $('filter-paid-checkbox').checked;
const activeUnit = activeKey ? activeKey.split('|')[3] : getUnit();
const sortedFiltered = sortMembersByUnit(filtered,activeUnit);
const displayData = isFilterPaid ? sortedFiltered.filter(r => total(r) > 0) : sortedFiltered;
const totalPages = Math.max(1,Math.ceil(displayData.length / itemsPerPage));
currentPage = Math.min(Math.max(1,currentPage),totalPages);
const startIndex =(currentPage - 1) * itemsPerPage;
const pageData = displayData.slice(startIndex,startIndex + itemsPerPage);
renderPagination(displayData.length,totalPages);
$('headers').innerHTML = DEFINITIONS
.map(([key,label]) => `<th class="${['id','paid','times','amount','action'].includes(key) ? 'center' : ''}">${label}</th>`)
.join('');
$('tbody').innerHTML = pageData.map((r,idx) => `<tr>${DEFINITIONS.map(([key]) =>{
let v = key === 'id' ?(startIndex + idx + 1) :
key === 'times' ? currentPayments(r).length :
key === 'amount' ? money(total(r)) :
key === 'action' ? `<button class="btn primary small payment" data-id="${r.id}">詳細</button>` :
r[key];
if(((key === 'member' || key === 'charity') && !v) ||(key === 'paid' && v == null)){
v = '<span class="blank">—</span>';
}
return `<td class="${['id','paid','times','amount','action'].includes(key) ? 'center' : ''}">${v}</td>`;
}).join('')}</tr>`).join('') || `<tr><td class="empty" colspan="${DEFINITIONS.length}">${activeKey ? '查無符合條件的資料' : '請選擇條件搜尋'}</td></tr>`;
document.querySelectorAll('.payment').forEach(btn =>{
btn.onclick =() =>{
btn.classList.add('loading');
btn.disabled = true;
setTimeout(() =>{
btn.classList.remove('loading');
btn.disabled = false;
payment(Number(btn.dataset.id));
},400);
};
});
}
function payment(id,detailYear){
const set = getSet();
const r = set.rows.find(row => row.id === id);
if(!r) return;
const searchedYear = $('year').value || '2026';
const currentDetailYear = detailYear || searchedYear;
const heqi = $('heqi').value;
const xieli = $('xieli').value;
const unit = getUnit();
const unitName = `${xieli} (${unit})`;
const certYear = r.certYear ||(r.charity === '02410' ? '1997' : '2010');
const dharmaName = r.dharmaName ||(r.charity === '02410' ? '本馨' : '—');
const isAlive = '存';
const spouseId = '— / —';
const spouseName = '—';
const spouseDharma = '—';
const spouseAlive = '—';
const detailKey =[currentDetailYear,heqi,xieli,unit].join('|');
const detailSet = records[detailKey];
const detailRow = detailSet ? detailSet.rows.find(row =>
(r.charity && row.charity === r.charity) ||
(r.member && row.member === r.member) ||
row.id === r.id
) : null;
const detailPayments = detailRow ? detailRow.payments :[];
const isDetailSub = detailSet ? detailSet.submitted : set.submitted;
const detailHasCurrent = detailSet ? detailSet.rows.some(row => currentPayments(row).length > 0) : false;
const detailHasHistorical = detailSet ? detailSet.rows.some(row => row.payments && row.payments.some(p => p.ledgerDate)) : false;
const isClosed = isDetailSub || Number(currentDetailYear) < 2026 ||(detailHasHistorical && !detailHasCurrent);
const hasExistingPayments = detailPayments.length > 0;
const maxPaidMonth = hasExistingPayments
? Math.max(...detailPayments.map(p => Number(p.month) || 0))
: 0;
let maxCount = hasExistingPayments ? Math.max(0,12 - maxPaidMonth) : 12;
const startMonthBlockHtml = hasExistingPayments ? '' : `<div class="inline-underline-field custom-select-group ${isClosed ? 'disabled' : ''}">
          <label>起始月份：</label>
          <div class="elegant-select" id="wrapper-start-month">
            <input type="hidden" id="payment-start-month" value="">
            <div class="elegant-select-trigger ${isClosed ? 'disabled' : ''}" id="trigger-start-month">
              <span id="text-start-month"></span>
              <span class="elegant-select-arrow">▾</span>
            </div>
            <div class="elegant-select-options hidden" id="options-start-month">
              ${Array.from({length: 12},(_,i) => `<div class="elegant-option" data-value="${i + 1}">${i + 1}</div>`).join('')}
            </div>
          </div>
        </div>`;
const yearOptionsHtml = Array.from($('year').options)
.map(opt => `<option value="${opt.value}" ${opt.value === currentDetailYear ? 'selected' : ''}>${opt.value} 年</option>`)
.join('');
const sortedPaymentsHtml =[...detailPayments]
.sort((a,b) => a.month - b.month)
.map(p => `<tr style="border-bottom: 1px solid #ecf0f6;">
      <td style="padding:12px 16px;">${p.month} 月</td>
      <td style="padding:12px 16px; color:#3d5176;">${p.date}</td>
      <td style="padding:12px 16px; color:#3d5176;">${p.settleDate || ''}</td>
      <td style="padding:12px 16px; color:#3d5176;">${p.ledgerDate || ''}</td>
      <td class="num-col" style="padding:12px 16px;">${p.amount}</td>
    </tr>`)
.join('') || '<tr><td colspan="5" class="empty" style="padding:30px; text-align:center; color:#5c6b7d;">目前尚無繳款紀錄</td></tr>';
const form = `
    <div style="font-size: 15px; color: #122a55; font-weight: 700; margin-bottom: 8px; padding-bottom: 4px; border-bottom: 1px solid #c9d8eb; display: flex; align-items: center; gap: 6px;">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4a6b9c" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
      基本資料
    </div>
    <div class="detail-grid" style="gap: 6px 8px; margin-bottom: 16px;">
      <div style="background:#eaf1fa; border:1px solid #c9d8eb; padding:5px 8px; border-radius:4px;"><small style="color:#122a55; font-size:14px; font-weight:700; display:block; margin-bottom:2px;">受證年度</small><div style="background:#ffffff; border: 1px solid #d9e3f1; padding:3px 6px; border-radius:3px; font-size:14px;">${certYear}</div></div>
      <div style="background:#eaf1fa; border:1px solid #c9d8eb; padding:5px 8px; border-radius:4px;"><small style="color:#122a55; font-size:14px; font-weight:700; display:block; margin-bottom:2px;">和氣名稱</small><div style="background:#ffffff; border: 1px solid #d9e3f1; padding:3px 6px; border-radius:3px; font-size:14px;">${heqi}</div></div>
      <div class="detail-grid-span-2" style="background:#eaf1fa; border:1px solid #c9d8eb; padding:5px 8px; border-radius:4px;"><small style="color:#122a55; font-size:14px; font-weight:700; display:block; margin-bottom:2px;">組別名稱</small><div style="background:#ffffff; border: 1px solid #d9e3f1; padding:3px 6px; border-radius:3px; font-size:14px;">${unitName}</div></div>

      <div style="background:#eaf1fa; border:1px solid #c9d8eb; padding:5px 8px; border-radius:4px;"><small style="color:#122a55; font-size:14px; font-weight:700; display:block; margin-bottom:2px;">委員 (委員號)</small><div style="background:#ffffff; border: 1px solid #d9e3f1; padding:3px 6px; border-radius:3px; font-size:14px;">${r.member || '—'}</div></div>
      <div style="background:#eaf1fa; border:1px solid #c9d8eb; padding:5px 8px; border-radius:4px;"><small style="color:#122a55; font-size:14px; font-weight:700; display:block; margin-bottom:2px;">姓名</small><div style="background:#ffffff; border: 1px solid #d9e3f1; padding:3px 6px; border-radius:3px; font-size:14px;">${r.name}</div></div>
      <div style="background:#eaf1fa; border:1px solid #c9d8eb; padding:5px 8px; border-radius:4px;"><small style="color:#122a55; font-size:14px; font-weight:700; display:block; margin-bottom:2px;">法號</small><div style="background:#ffffff; border: 1px solid #d9e3f1; padding:3px 6px; border-radius:3px; font-size:14px;">${dharmaName}</div></div>
      <div style="background:#eaf1fa; border:1px solid #c9d8eb; padding:5px 8px; border-radius:4px;"><small style="color:#122a55; font-size:14px; font-weight:700; display:block; margin-bottom:2px;">存歿</small><div style="background:#ffffff; border: 1px solid #d9e3f1; padding:3px 6px; border-radius:3px; font-size:14px;">${isAlive}</div></div>

      <div style="background:#eaf1fa; border:1px solid #c9d8eb; padding:5px 8px; border-radius:4px;"><small style="color:#122a55; font-size:14px; font-weight:700; display:block; margin-bottom:2px;">配偶委員 (慈誠號)</small><div style="background:#ffffff; border: 1px solid #d9e3f1; padding:3px 6px; border-radius:3px; font-size:14px;">${r.charity || '—'}</div></div>
      <div style="background:#eaf1fa; border:1px solid #c9d8eb; padding:5px 8px; border-radius:4px;"><small style="color:#122a55; font-size:14px; font-weight:700; display:block; margin-bottom:2px;">配偶姓名</small><div style="background:#ffffff; border: 1px solid #d9e3f1; padding:3px 6px; border-radius:3px; font-size:14px;">${spouseName}</div></div>
      <div style="background:#eaf1fa; border:1px solid #c9d8eb; padding:5px 8px; border-radius:4px;"><small style="color:#122a55; font-size:14px; font-weight:700; display:block; margin-bottom:2px;">配偶法號</small><div style="background:#ffffff; border: 1px solid #d9e3f1; padding:3px 6px; border-radius:3px; font-size:14px;">${spouseDharma}</div></div>
      <div style="background:#eaf1fa; border:1px solid #c9d8eb; padding:5px 8px; border-radius:4px;"><small style="color:#122a55; font-size:14px; font-weight:700; display:block; margin-bottom:2px;">配偶存歿</small><div style="background:#ffffff; border: 1px solid #d9e3f1; padding:3px 6px; border-radius:3px; font-size:14px;">${spouseAlive}</div></div>
    </div>

    <div style="margin-bottom: 24px;">
      <label style="display:block; color:#3d5176; margin-bottom:4px; font-size:14px; font-weight:700;">備註：</label>
      <input type="text" id="remark-input" class="remark-input" placeholder="請輸入備註內容..." value="${