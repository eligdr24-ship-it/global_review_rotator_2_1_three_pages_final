let current = null;
let LAST = null;
const $ = id => document.getElementById(id);
function theme(){ document.documentElement.dataset.theme = localStorage.theme === 'dark' ? 'dark' : ''; }
function toggleTheme(){ localStorage.theme = localStorage.theme === 'dark' ? 'light' : 'dark'; theme(); }
theme();
['theme','theme2'].forEach(id => { const el=$(id); if(el) el.onclick = toggleTheme; });
async function api(p,opt){
  const r = await fetch(p,opt);
  const text = await r.text();
  let j;
  try { j = text ? JSON.parse(text) : {}; }
  catch { throw new Error(`Backend returned ${r.status}: ${text.slice(0,120)}`); }
  if(!r.ok) throw new Error(j.error || 'Request failed');
  return j;
}
function esc(s){ return String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function localTime(iso){ try { return new Date(iso).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}); } catch { return iso || ''; } }
function setText(id,val){ const el=$(id); if(el) el.textContent = val ?? '—'; }
function setWidth(id,p){ const el=$(id); if(el) el.style.width = `${Math.max(0,Math.min(100,p))}%`; }
function fill(s){
  const totalLinks=s.totalLinks||0,totalTexts=s.totalTexts||0;
  const doneLinks=Math.max(totalLinks-(s.linksRemaining||0),0), usedTexts=Math.max(totalTexts-(s.textsRemaining||0),0);
  const linkPct=totalLinks?doneLinks/totalLinks*100:0, textPct=totalTexts?usedTexts/totalTexts*100:0, overall=(linkPct+textPct)/2;
  setText('totalLinks', totalLinks); setText('linksRemaining', s.linksRemaining); setText('doneToday', s.doneToday); setText('totalTexts', totalTexts); setText('textsRemaining', s.textsRemaining);
  setText('overallPct', `${Math.round(overall)}%`); setText('linkProgressText', `${doneLinks} / ${totalLinks}`); setText('textProgressText', `${usedTexts} / ${totalTexts}`);
  const ring=$('overallRing'); if(ring) ring.style.setProperty('--p', overall.toFixed(1));
  const tr=$('todayRing'); if(tr) tr.style.setProperty('--p', Math.min(100,(s.doneToday||0)*4));
  setWidth('linkBar', linkPct); setWidth('textBar', textPct);
  setText('updatedLabel', `● Last updated: ${s.updatedAt ? new Date(s.updatedAt).toLocaleString() : '—'}`);
}
function setEmpty(msg){ $('txt').value = msg; $('open').href = '#'; $('linkLabel').textContent = ''; current = null; const p=$('readyPill'); if(p) p.textContent='Complete'; }
async function loadNext(){
  const j = await api('/api/next');
  fill(j.status);
  if (j.completed) { setEmpty('All available links or text suggestions have already been marked done. Upload more data or reset progress in admin.'); return; }
  current = j;
  $('txt').value = j.text; $('open').href = j.link; $('linkLabel').textContent = `Link ${j.linkIdx+1}: ${j.link}`; $('copy').textContent = '▣ Copy Text'; const p=$('readyPill'); if(p) p.textContent='Ready';
}
function renderActivity(history){
  const rows = (history||[]).slice(0,4);
  const el=$('activityList'); if(!el) return;
  el.innerHTML = rows.length ? rows.map(h => `<div class="activity-item"><div class="activity-icon">✓</div><div><b>Marked link #${Number(h.linkIdx)+1} as done</b><p>${esc(h.link)}</p><p>${esc(h.text)}</p></div><div class="activity-time">${esc(localTime(h.at))}<br>${esc(h.day)}</div></div>`).join('') : '<p class="small">No submissions yet.</p>';
}
function renderHistory(history){
  const el=$('historyRows'); if(!el) return;
  el.innerHTML = history.length ? history.map(h => `<tr><td>${esc(localTime(h.at))}</td><td>${esc(h.day)}</td><td class="break"><a href="${esc(h.link)}" target="_blank" rel="noopener">${esc(h.link)}</a></td><td>${esc(h.text)}</td></tr>`).join('') : '<tr><td colspan="4">No submissions found.</td></tr>';
  setText('resultCount', `Showing ${history.length} result${history.length===1?'':'s'}`);
}
function applyFilter(){
  const q = ($('searchBox')?.value || '').toLowerCase().trim();
  const rows = LAST?.report?.history || [];
  const filtered = q ? rows.filter(h => `${h.link} ${h.text} ${h.day}`.toLowerCase().includes(q)) : rows;
  renderHistory(filtered);
}
function renderReport(j){
  LAST = j;
  fill(j);
  const hist = j.report?.history || [];
  renderActivity(hist);
  applyFilter();
  setText('totalDoneMetric', hist.length);
  const days = Number($('rangeDays')?.value || 365);
  setText('avgDayMetric', days ? (hist.length / days).toFixed(2) : '0.00');
  setText('trendChip', `Showing ${$('rangeDays')?.selectedOptions?.[0]?.text || '1Y'}`);
}
async function refreshReport(){ renderReport(await api(`/api/report?days=${$('rangeDays')?.value || 365}`)); }
async function refreshAll(){
  const btn=$('refreshBtn'); if(btn) btn.classList.add('spinning');
  await loadNext(); await refreshReport();
  if(btn) setTimeout(()=>btn.classList.remove('spinning'), 500);
}
$('next').onclick = loadNext;
$('copy').onclick = async()=>{ try { await navigator.clipboard.writeText($('txt').value); $('copy').textContent = 'Copied ✅'; } catch { alert('Copy failed. Select the text and copy manually.'); } };
$('done').onclick = async()=>{ if(!current) return; await api('/api/done',{ method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ linkIdx:current.linkIdx, textIdx:current.textIdx }) }); await refreshAll(); };
const rb=$('refreshBtn'); if(rb) rb.onclick = refreshAll;
const rd=$('rangeDays'); if(rd) rd.onchange = refreshReport;
const sb=$('searchBox'); if(sb) sb.oninput = applyFilter;
const fb=$('filterBtn'); if(fb) fb.onclick = applyFilter;
api('/api/status').then(fill).then(loadNext).then(refreshReport).catch(e=>alert(e.message));
