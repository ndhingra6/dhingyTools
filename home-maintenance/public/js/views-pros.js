// Pros you've used: the list and the dialog for one pro and their jobs.
import { store, today, money } from './ctx.js';
import { h, icon, button, plural, toast, openDialog, dialogHead, field, segmented } from './ui.js';
import { shortDate, isISO } from './schedule.js';
import { amount } from './store.js';
import { currencySymbol } from './money.js';
import { REHIRE, proTotals, jobTitle, linkedTitle, linkGone } from './pros.js';
import { taskDialog } from './forms.js';

const ORDER = { yes: 0, '': 1, maybe: 2, no: 3 };

/** A job's link to the task or project it was for, or its title as plain text. */
function jobLink(s, j) {
  const title = jobTitle(s, j);
  const task = j.taskId && s.tasks.find(t => t.id === j.taskId);
  if (task) return h('button', { type: 'button', class: 'name-link', onclick: () => taskDialog(task) }, title);
  const project = j.projectId && s.projects.find(p => p.id === j.projectId);
  if (project) return h('a', { class: 'name-link', href: `#/project/${project.id}` }, title);
  return h('span', null, title, linkGone(s, j) && !j.what && j.label ? h('span', { class: 'muted' }, ' (deleted)') : null);
}

const rehireBadge = p => (p.rehire ? h('p', { class: `rehire ${p.rehire}` }, icon(p.rehire === 'no' ? 'ban' : p.rehire === 'yes' ? 'check' : 'alert'), REHIRE[p.rehire]) : null);

export function pros() {
  const s = store.state;
  const now = today();
  const list = [...s.pros].sort((a, b) => ORDER[a.rehire] - ORDER[b.rehire] || a.name.localeCompare(b.name));
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Pros you’ve used'), h('p', { class: 'muted' }, 'Who did each job, how to reach them, what they charged and whether you’d hire them again.')),
      h('div', { class: 'row-actions' }, button('Add a pro', { kind: 'primary', ico: 'plus', onclick: () => proDialog(null) }))),
    list.length ? h('div', { class: 'app-grid' }, list.map(p => {
      const t = proTotals(p);
      return h('article', { class: 'card app-card' },
        h('div', { class: 'app-head' },
          h('span', { class: 'app-emoji', 'aria-hidden': 'true' }, '👷'),
          h('div', { class: 'grow' }, h('h2', null, p.name),
            h('p', { class: 'muted small' }, [p.trade, t.jobs ? plural(t.jobs, 'job') : 'No jobs yet', t.spent ? money(t.spent) : null, t.last ? `last ${shortDate(t.last, now)}` : null].filter(Boolean).join(' · '))),
          h('button', { type: 'button', class: 'icon-btn sm', title: 'Edit', 'aria-label': `Edit ${p.name}`, onclick: () => proDialog(p) }, icon('edit'))),
        rehireBadge(p),
        p.phone || p.email || p.website ? h('dl', { class: 'facts' },
          p.phone ? [h('dt', null, 'Phone'), h('dd', null, h('a', { href: `tel:${p.phone.replace(/[^\d+]/g, '')}` }, p.phone))] : null,
          p.email ? [h('dt', null, 'Email'), h('dd', null, h('a', { href: `mailto:${p.email}` }, p.email))] : null,
          p.website ? [h('dt', null, 'Website'), h('dd', null, h('a', { href: p.website, target: '_blank', rel: 'noopener noreferrer' }, p.website.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')))] : null) : null,
        p.jobs.length ? h('ul', { class: 'hist' }, p.jobs.slice(0, 5).map(j => h('li', null,
          h('span', { class: 'num hist-date' }, j.date ? shortDate(j.date, now) : '—'),
          h('span', { class: 'grow' }, jobLink(s, j)),
          h('span', { class: 'num' }, j.cost != null ? money(j.cost) : '')))) : null,
        p.jobs.length > 5 ? h('p', { class: 'muted small' }, `and ${p.jobs.length - 5} earlier`) : null,
        p.notes ? h('p', { class: 'muted small notes' }, p.notes) : null);
    })) : h('div', { class: 'card empty' }, h('h2', null, 'No pros yet'), h('p', null, 'Add the plumber, the lawn service or the handyman once, then log each job they do and what it cost.')));
}

/** Adds or changes a pro and their jobs. */
export function proDialog(pro) {
  const isNew = !pro;
  const x = pro || { name: '', trade: '', phone: '', email: '', website: '', rehire: '', notes: '', jobs: [] };
  return openDialog(close => {
    const s = store.state;
    const now = today();
    const text = (value, attrs = {}) => h('input', { type: 'text', value, maxlength: 120, ...attrs });
    const name = text(x.name, { required: true, autofocus: isNew, placeholder: 'e.g. Reliable Plumbing' });
    const trade = text(x.trade, { placeholder: 'e.g. Plumber, lawn service, HVAC' });
    const phone = text(x.phone, { type: 'tel', maxlength: 40 });
    const email = text(x.email, { type: 'email' });
    const website = h('input', { type: 'url', value: x.website, maxlength: 300, placeholder: 'https://' });
    const notes = h('textarea', { rows: 3, maxlength: 1000, placeholder: 'Who to ask for, when they’re free, what went well or didn’t…' }, x.notes);
    let rehire = x.rehire;
    let jobs = x.jobs.map(j => ({ ...j }));

    const moneyBox = (value, attrs = {}) => h('span', { class: 'money-in' }, h('span', { class: 'cur' }, currencySymbol(s.settings.currency)),
      h('input', { type: 'text', inputmode: 'decimal', value: value ?? '', placeholder: '0.00', ...attrs }));
    const linkSelect = () => h('select', { 'aria-label': 'For a task or project' },
      h('option', { value: '' }, 'Not linked'),
      s.tasks.length ? h('optgroup', { label: 'Tasks' }, [...s.tasks].sort((a, b) => a.title.localeCompare(b.title)).map(t => h('option', { value: `t:${t.id}` }, t.title))) : null,
      s.projects.length ? h('optgroup', { label: 'Projects' }, s.projects.map(p => h('option', { value: `p:${p.id}` }, p.title))) : null);
    const linkOf = v => ({ taskId: v.startsWith('t:') ? v.slice(2) : '', projectId: v.startsWith('p:') ? v.slice(2) : '' });

    const jobList = h('ul', { class: 'hist' });
    const drawJobs = () => jobList.replaceChildren(...jobs.map(j => h('li', null,
      h('span', { class: 'num hist-date' }, j.date ? shortDate(j.date, now) : '—'),
      h('span', { class: 'grow' }, jobTitle(s, j)),
      h('span', { class: 'hist-cost' }, moneyBox(j.cost ?? '', {
        'aria-label': `Cost of ${jobTitle(s, j)}`,
        onchange: e => { j.cost = amount(e.target.value); e.target.value = j.cost ?? ''; },
      })),
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove job', 'aria-label': `Remove ${jobTitle(s, j)}`, onclick: () => { jobs = jobs.filter(y => y !== j); drawJobs(); } }, icon('x')))));
    drawJobs();

    const jobDate = h('input', { type: 'date', value: now, 'aria-label': 'Date' });
    const jobWhat = h('input', { type: 'text', maxlength: 160, placeholder: 'What they did (or pick a task)', 'aria-label': 'What they did' });
    const jobCost = moneyBox('', { 'aria-label': 'What they charged' });
    const jobFor = linkSelect();
    const addJob = () => {
      const link = linkOf(jobFor.value);
      if (!jobWhat.value.trim() && !link.taskId && !link.projectId) { jobWhat.focus(); toast('Say what they did, or pick the task or project'); return; }
      jobs.push({ date: isISO(jobDate.value) ? jobDate.value : '', what: jobWhat.value.trim(), cost: amount(jobCost.querySelector('input').value), ...link });
      jobs.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      jobWhat.value = '';
      jobCost.querySelector('input').value = '';
      jobFor.value = '';
      drawJobs();
    };

    return h('form', {
      class: 'dlg-body', onsubmit: e => {
        e.preventDefault();
        // A job typed in but not added yet is saved too.
        if (jobWhat.value.trim() || jobFor.value) addJob();
        // Remember each linked task's or project's name, in case it's deleted later.
        jobs = jobs.map(j => ({ ...j, label: linkedTitle(s, j) || j.label || '' }));
        const saved = store.savePro({ ...x, name: name.value, trade: trade.value, phone: phone.value, email: email.value, website: website.value, rehire, notes: notes.value, jobs });
        close(saved);
        toast(isNew ? `Added ${saved.name}` : 'Saved');
      },
    },
    dialogHead(isNew ? 'Add a pro' : x.name, close, h('span', { class: 'dlg-ico', 'aria-hidden': 'true' }, '👷')),
    h('div', { class: 'grid2' }, field('Name or company', name), field('What they do', trade)),
    h('div', { class: 'grid2' }, field('Phone', phone), field('Email', email)),
    field('Website', website),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Would you hire them again?'),
      segmented([['yes', 'Yes'], ['maybe', 'Not sure'], ['no', 'No'], ['', 'Not said']], rehire, v => { rehire = v; }, { label: 'Would you hire them again?' })),
    h('section', { class: 'set' },
      h('h3', null, icon('wrench'), 'Jobs they did'),
      jobList,
      h('div', { class: 'done-on' }, jobDate, jobWhat, jobCost, jobFor, button('Add job', { kind: 'soft', ico: 'plus', onclick: addJob })),
      h('p', { class: 'field-hint' }, 'Link a job to a task or project to see who did it there. A charge counts in your yearly spending when the job isn’t linked; for a linked job, log the cost on the task or project so it isn’t counted twice.')),
    field('Notes', notes),
    h('div', { class: 'dlg-actions' },
      isNew ? null : button('Delete', {
        kind: 'ghost danger-text', ico: 'trash', onclick: () => {
          const undo = store.removePro(x.id);
          close();
          toast(`Deleted ${x.name}`, { action: 'Undo', onAction: () => store.restorePro(undo) });
        },
      }),
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(isNew ? 'Add' : 'Save', { kind: 'primary', type: 'submit' })));
  }, { label: isNew ? 'Add a pro' : x.name });
}
