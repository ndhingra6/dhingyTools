// The home page's "Back up all my tools" dialog. The logic is in backup.js.
import { describe, describeStorage, makeBackup, backupFileName, readBackup, restore, snapshot, formatSize } from './backup.js';

const $ = id => document.getElementById(id);
const el = (tag, attrs = {}, text) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
};

const dlg = $('bkdlg');
const status = $('bk-status');
let pending = null; // { created, data } read from a file, waiting for "Restore"

function saveFile(obj, name) {
  const blob = new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function row(r, withBox) {
  const li = el('li', { class: 'bk-row' });
  const label = el(withBox ? 'label' : 'div', { class: 'bk-name' });
  if (withBox) {
    const box = el('input', { type: 'checkbox', value: r.app.id });
    box.checked = true;
    box.onchange = syncRestoreButton;
    label.append(box);
  }
  label.append(el('strong', {}, r.app.name));
  li.append(label, el('span', { class: 'bk-sum' }, r.summary), el('span', { class: 'bk-size' }, formatSize(r.bytes)));
  return li;
}

function renderHere() {
  const rows = describeStorage(localStorage);
  const list = $('bk-here');
  list.replaceChildren(...rows.map(r => row(r, false)));
  $('bk-empty').hidden = rows.length > 0;
  $('bk-download').disabled = rows.length === 0;
}

function chosen() {
  return [...$('bk-file-list').querySelectorAll('input:checked')].map(b => b.value);
}
function syncRestoreButton() {
  const n = chosen().length;
  $('bk-restore').disabled = n === 0;
  $('bk-restore').textContent = n === 1 ? 'Restore 1 tool' : `Restore ${n} tools`;
}

function showPending() {
  const rows = describe(pending.data);
  const when = pending.created ? new Date(pending.created) : null;
  $('bk-file-when').textContent = when && !isNaN(when)
    ? `Backup from ${when.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}, ${when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}. Tick the tools to restore:`
    : 'Tick the tools to restore:';
  $('bk-file-list').replaceChildren(...rows.map(r => row(r, true)));
  $('bk-pick').hidden = true;
  $('bk-confirm').hidden = false;
  syncRestoreButton();
}

function resetRestore() {
  pending = null;
  $('bk-file').value = '';
  $('bk-pick').hidden = false;
  $('bk-confirm').hidden = true;
}

async function openFile(file) {
  status.textContent = '';
  try {
    pending = readBackup(await file.text());
    showPending();
  } catch (e) {
    resetRestore();
    status.textContent = e.message || 'That file couldn’t be read.';
  }
}

$('bk-btn').onclick = () => { status.textContent = ''; resetRestore(); renderHere(); dlg.showModal(); };
$('bk-close').onclick = $('bk-done').onclick = () => dlg.close();
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

$('bk-download').onclick = () => {
  const now = new Date();
  saveFile(makeBackup(localStorage, now), backupFileName(now));
  status.textContent = 'Backup downloaded. Keep it somewhere safe, like your cloud drive or email.';
};

$('bk-file').onchange = e => { const f = e.target.files[0]; if (f) openFile(f); };
const drop = $('bk-drop');
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', e => {
  e.preventDefault(); drop.classList.remove('over');
  const f = e.dataTransfer.files[0]; if (f) openFile(f);
});

$('bk-cancel').onclick = () => { resetRestore(); status.textContent = ''; };
$('bk-restore').onclick = () => {
  if (!pending) return;
  const ids = chosen();
  if (!ids.length) return;
  if ($('bk-safety').checked && Object.keys(snapshot(localStorage)).length) {
    const now = new Date();
    saveFile(makeBackup(localStorage, now), backupFileName(now).replace('.json', '-before-restore.json'));
  }
  try {
    restore(localStorage, pending.data, ids);
  } catch {
    status.textContent = 'This browser ran out of space while restoring. Some tools may be only partly restored: remove some background photos or old data and try again.';
    return;
  }
  const names = describe(pending.data).filter(r => ids.includes(r.app.id)).map(r => r.app.name);
  resetRestore();
  renderHere();
  status.textContent = `Restored ${names.join(', ')}. If any of those tools is open in another tab, reload it to see the restored data.`;
  if (ids.includes('home')) setTimeout(() => location.reload(), 1500);
};
