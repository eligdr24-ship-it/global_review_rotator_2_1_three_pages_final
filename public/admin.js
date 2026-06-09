let PASS = '';
let LAST = null;
let FILTERED = [];
const $ = id => document.getElementById(id);
async function api(p,opt={}){
  opt.headers = { ...(opt.headers || {}), 'Content-Type':'application/json', 'x-admin-password':PASS };
  const r = await fetch(p,opt);
  const text = await r.text();
  let j;
  try { j = text ? JSON.parse(text) : {}; }
  catch { throw new Error(`Backend returned ${r.status}: ${text.slice(0,120)}`); }
  if(!r.ok) throw new Error(j.error || 'Request failed');
  return j;
}
function localTime(iso){ try { return new Date(iso).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}); } catch { return iso || ''; } }
function esc(s){ return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function setText(id,val){ const el=$(id); if(el) el.textContent = val ?? '—'; }
function setWidth(id,p){ const el=$(id); if(el) el.style.width = `${Math.max(0,Math.min(100,p))}%`; }
function fillProgress(j){
  const totalLinks=j.totalLinks||0,totalTexts=j.totalTexts||0;
  const doneLinks=Math.max(totalLinks-(j.linksRemaining||0),0), usedTexts=Math.max(totalTexts-(j.textsRemaining||0),0);
  const linkPct=totalLinks?doneLinks/totalLinks*100:0, textPct=totalTexts?usedTexts/totalTexts*100:0, overall=(linkPct+textPct)/2;
  setText('links', totalLinks); setText('linksRemaining', j.linksRemaining); setText('texts', totalTexts); setText('remain', j.textsRemaining); setText('done', j.doneToday);
  setText('overallPct', `${Math.round(overall)}%`); setText('linkProgressText', `${doneLinks} / ${totalLinks}`); setText('textProgressText', `${usedTexts} / ${totalTexts}`);
  const ring=$('overallRing'); if(ring) ring.style.setProperty('--p', overall.toFixed(1));
  const tr=$('todayRing'); if(tr) tr.style.setProperty('--p', Math.min(100,(j.doneToday||0)*4));
  setWidth('linkBar', linkPct); setWidth('textBar', textPct);
  setText('updated', `● Last updated: ${j.updatedAt ? new Date(j.updatedAt).toLocaleString() : '—'}`);
  setText('trendChip', `Showing ${$('rangeDays')?.selectedOptions?.[0]?.text || '1Y'}`);
}
function renderActivity(history){
  const rows = (history||[]).slice(0,5);
  $('activityList').innerHTML = rows.length ? rows.map(h => `<div class="activity-item"><div class="activity-icon">✓</div><div><b>Marked link #${Number(h.linkIdx)+1} as done</b><p>${esc(h.link)}</p><p>${esc(h.text)}</p></div><div class="activity-time">${esc(localTime(h.at))}<br>${esc(h.day)}</div></div>`).join('') : '<p class="small">No submissions yet.</p>';
}
function applyFilter(){
  const q = ($('searchBox')?.value || '').toLowerCase().trim();
  const rows = LAST?.report?.history || [];
  FILTERED = q ? rows.filter(h => `${h.link} ${h.text} ${h.day}`.toLowerCase().includes(q)) : rows;
  renderHistory(FILTERED);
}
function renderHistory(history){
  $('historyRows').innerHTML = history.length ? history.map(h => `<tr><td>${esc(localTime(h.at))}</td><td>${esc(h.day)}</td><td class="break"><a href="${esc(h.link)}" target="_blank" rel="noopener">${esc(h.link)}</a></td><td>${esc(h.text)}</td></tr>`).join('') : '<tr><td colspan="4">No submissions found.</td></tr>';
  setText('resultCount', `Showing ${history.length} result${history.length===1?'':'s'}`);
}
function drawChart(daily){
  const svg = $('dailyChart'); if(!svg) return;
  const rows = (daily||[]).slice().reverse();
  const W=700,H=260,P=24;
  if(!rows.length){ svg.innerHTML='<text x="20" y="40" fill="currentColor">No data yet</text>'; return; }
  const max = Math.max(1,...rows.map(d=>d.doneCount));
  const points = rows.map((d,i)=>{ const x = P + (rows.length===1?0:i*(W-P*2)/(rows.length-1)); const y = H-P - (d.doneCount/max)*(H-P*2); return {x,y,d}; });
  const line = points.map((p,i)=>`${i?'L':'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = `${line} L${points[points.length-1].x},${H-P} L${points[0].x},${H-P} Z`;
  const grid = [0,1,2,3,4].map(i=>`<line class="chart-grid" x1="${P}" x2="${W-P}" y1="${P+i*(H-P*2)/4}" y2="${P+i*(H-P*2)/4}"/>`).join('');
  const dots = points.filter((_,i)=> i%Math.max(1,Math.ceil(points.length/14))===0 || i===points.length-1).map(p=>`<circle class="chart-dot" cx="${p.x}" cy="${p.y}" r="4"><title>${esc(p.d.day)}: ${p.d.doneCount}</title></circle>`).join('');
  svg.innerHTML = `<defs><linearGradient id="gradLine" x1="0" x2="1"><stop offset="0" stop-color="#7c3aed"/><stop offset="1" stop-color="#007aff"/></linearGradient><linearGradient id="gradArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7c3aed" stop-opacity=".22"/><stop offset="1" stop-color="#7c3aed" stop-opacity="0"/></linearGradient></defs>${grid}<path class="chart-area" d="${area}"/><path class="chart-line" d="${line}"/>${dots}`;
}
function renderAll(j){
  LAST = j;
  fillProgress(j);
  renderActivity(j.report?.history || []);
  drawChart(j.report?.daily || []);
  applyFilter();
}
async function refresh(){
  const days = $('rangeDays')?.value || 365;
  renderAll(await api(`/api/admin/data?days=${days}`));
}
$('loginBtn').onclick = async()=>{
  PASS = $('pass').value;
  const r = await fetch('/api/admin/login',{ method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({password:PASS}) });
  if(!r.ok) return alert('Wrong password');
  $('login').classList.add('hidden'); $('panel').classList.remove('hidden'); refresh();
};
function readWorkbook(file){
  return new Promise((resolve,reject)=>{
    const reader = new FileReader();
    reader.onload = e => {
      try{
        const wb = XLSX.read(new Uint8Array(e.target.result), { type:'array' });
        const sheetToCol = name => {
          const ws = wb.Sheets[name] || wb.Sheets[wb.SheetNames.find(s => s.toLowerCase() === name.toLowerCase())] || wb.Sheets[wb.SheetNames[0]];
          return XLSX.utils.sheet_to_json(ws,{header:1}).map(r => String(r[0] || '').trim()).filter(Boolean);
        };
        resolve({ links:sheetToCol('Links'), texts:sheetToCol('Texts') });
      }catch(err){ reject(err); }
    };
    reader.onerror = reject; reader.readAsArrayBuffer(file);
  });
}
$('uploadBtn').onclick = async()=>{
  try{
    const f = $('file').files[0];
    if(!f) return alert('Choose an Excel file first');
    const data = await readWorkbook(f);
    if(!confirm(`Replace current data with ${data.links.length} links and ${data.texts.length} texts?`)) return;
    const r = await api('/api/admin/upload',{ method:'POST', body:JSON.stringify(data) });
    renderAll(r.status); alert('Uploaded ✅');
  }catch(e){ alert(e.message); }
};
$('undo').onclick = async()=>renderAll((await api('/api/admin/undo',{method:'POST',body:'{}'})).status);
$('resetToday').onclick = async()=>{ if(confirm('Reset today submissions?')) renderAll((await api('/api/admin/reset-today',{method:'POST',body:'{}'})).status); };
$('resetAll').onclick = async()=>{ if(confirm('Reset ALL progress?')) renderAll((await api('/api/admin/reset-all',{method:'POST',body:'{}'})).status); };
$('rangeDays').onchange = refresh;
$('searchBox').oninput = applyFilter;
$('filterBtn').onclick = applyFilter;
async function downloadExcelReport(){
  try{
    if (typeof XLSX === 'undefined') return alert('Excel library is still loading. Please wait a moment and try again.');
    const j = await api('/api/admin/data?days=365');
    const doneSet = new Set(j.doneLinkIndexes || []);
    const usedSet = new Set(j.usedTextIndexes || []);
    const wb = XLSX.utils.book_new();
    const summary = [['Report Generated', new Date().toLocaleString()],['Last Updated', j.updatedAt || ''],['Total Links', j.totalLinks],['Links Remaining', j.linksRemaining],['Total Texts', j.totalTexts],['Texts Remaining', j.textsRemaining],['Done Today', j.doneToday],['History Range', 'Up to 1 year back']];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), 'Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Day','Done Count'], ...((j.report?.daily || []).map(d => [d.day, d.doneCount]))]), 'Daily Counter');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Time','Day','Link Index','Text Index','Link','Content'], ...((j.report?.history || []).map(h => [new Date(h.at).toLocaleString(), h.day, h.linkIdx, h.textIdx, h.link, h.text]))]), 'Submitted History');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Index','Link','Status'], ...(j.links || []).map((link, i) => [i + 1, link, doneSet.has(i) ? 'Done' : 'Active'])]), 'All Links');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Index','Content','Status'], ...(j.texts || []).map((text, i) => [i + 1, text, usedSet.has(i) ? 'Used' : 'Active'])]), 'All Texts');
    XLSX.writeFile(wb, `global-review-rotator-report-${new Date().toISOString().slice(0,10)}.xlsx`);
  }catch(e){ alert(e.message); }
}
$('downloadExcel').onclick = downloadExcelReport;
