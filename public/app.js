let current = null;
const $ = id => document.getElementById(id);
async function api(p,opt){
  const r = await fetch(p,opt);
  const text = await r.text();
  let j;
  try { j = text ? JSON.parse(text) : {}; }
  catch { throw new Error(`Backend returned ${r.status}: ${text.slice(0,120)}`); }
  if(!r.ok) throw new Error(j.error || 'Request failed');
  return j;
}
function setText(id,val){ const el=$(id); if(el) el.textContent = val ?? '—'; }
function setEmpty(msg){
  $('txt').value = msg;
  $('open').href = '#';
  const link=$('openTextLink'); if(link){ link.href='#'; link.textContent='No active link'; }
  current = null;
  const p=$('readyPill'); if(p) p.textContent='Complete';
}
async function loadNext(){
  const j = await api('/api/next');
  if (j.completed) { setEmpty('All available links or text suggestions have already been marked done. Upload more data or reset progress in admin.'); return; }
  current = j;
  $('txt').value = j.text;
  $('open').href = j.link;
  const link=$('openTextLink'); if(link){ link.href=j.link; link.textContent=j.link; }
  const label=$('linkLabel'); if(label) label.textContent = `Link ${j.linkIdx+1}: ${j.link}`;
  $('copy').textContent = '▣ Copy Text';
  const p=$('readyPill'); if(p) p.textContent='Ready';
  setText('updatedLabel', 'Refreshed just now');
}
$('next').onclick = loadNext;
$('copy').onclick = async()=>{ try { await navigator.clipboard.writeText($('txt').value); $('copy').textContent = 'Copied ✅'; } catch { alert('Copy failed. Select the text and copy manually.'); } };
$('done').onclick = async()=>{ if(!current) return; await api('/api/done',{ method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ linkIdx:current.linkIdx, textIdx:current.textIdx }) }); await loadNext(); };
loadNext().catch(e=>alert(e.message));
