import { weigh, DEFAULT_MIX } from './rank.mjs'
const [owner, repo] = location.hostname.endsWith('.github.io') ? [location.hostname.split('.')[0], location.pathname.split('/')[1]] : ['utkarshch', 'household-discovery']
const FILE = `https://api.github.com/repos/${owner}/${repo}/contents/config/setup.json`
const ADDON = new URL('../manifest.json', location.href)
const $ = s => document.querySelector(s), list = $('#list'), detail = $('#detail'), bar = $('#bar'), dialog = $('#dialog')
// Every piece of text goes in as text, never as HTML: film titles come from other people's websites
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v
    else if (k === 'style') for (const [a, b] of Object.entries(v)) el.style.setProperty(a, b)
    else el.setAttribute(k, v === true ? '' : v)
  }
  el.append(...kids.flat(Infinity).filter(x => x != null && x !== false)); return el
}
const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`
const DIALS = { quality: 'Quality', agreement: 'Agreement', fresh: 'New finds', shuffle: 'Shuffle' }
const PRESETS = { Balanced: { ...DEFAULT_MIX }, 'Top rated': { quality: 100, agreement: 30, fresh: 0, shuffle: 0 }, 'New finds first': { quality: 30, agreement: 10, fresh: 100, shuffle: 40 }, 'Different every night': { quality: 10, agreement: 0, fresh: 10, shuffle: 100 } }
const HELP = { Balanced: 'Good films first, reshuffled a little every night.', 'Top rated': 'Highest ratings first. The order rarely changes.', 'New finds first': 'Titles found in the last three weeks lead.', 'Different every night': 'A new mix each day, whatever the rating.', source: 'Exactly as the source lists them.', custom: 'Your own mix of the dials below.' }
const GROUPS = ['Cult & strange', 'Critics', 'Festivals', 'India', 'Asia', 'Documentary', 'Animation', 'Video', 'Yours']
const VIDEO = new Set(['hackertube', 'hackernews']), ALL = ['movie', 'tvMovie', 'short', 'tvShort', 'tvSpecial', 'video']
const GENRES = ['', 'Action', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Music', 'Musical', 'Mystery', 'Romance', 'Sci-Fi', 'Sport', 'Thriller', 'War', 'Western']
let key = localStorage.getItem('hd-key') || '', setup, saved, sha, status = {}, tab = 'rows', sel = { rows: null, sources: null }, group = 'All', message = null, busy = false
const files = {}
// Stremio only notices added, renamed or moved rows after a reinstall
const shape = s => JSON.stringify(JSON.parse(s).rows.filter(r => !r.off).map(r => [r.id, r.name]))
const media = s => VIDEO.has(s?.plugin) ? 'channel' : 'movie'
const changed = () => setup && JSON.stringify(setup) !== saved
const encode = t => btoa(Array.from(new TextEncoder().encode(t), b => String.fromCharCode(b)).join(''))
const decode = t => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s/g, '')), c => c.charCodeAt(0)))
const headers = () => ({ accept: 'application/vnd.github+json', ...(key && { authorization: `Bearer ${key}` }) })
const live = async p => { const r = await fetch(`${p}?${Date.now()}`, { cache: 'no-store' }); if (!r.ok) throw new Error(p); return r.json() }

async function load() {
  status = await live('status.json').catch(() => ({}))
  const r = await fetch(FILE, { headers: headers(), cache: 'no-store' })
  if (r.status === 401) { forget(); throw new Error('That access key is no longer valid. Enter a new one.') }
  if (!r.ok) throw new Error(r.status === 403 ? 'GitHub is limiting requests. Enter the access key or try again in an hour.' : `Could not load the settings (${r.status}).`)
  const f = await r.json(); sha = f.sha; setup = JSON.parse(decode(f.content)); saved = JSON.stringify(setup)
}
function forget() { key = ''; localStorage.removeItem('hd-key') }

async function publish() {
  if (!key) return askKey(publish)
  const empty = setup.rows.find(r => !r.name.trim() || (!r.off && !r.feeds.length))
  if (empty) { tab = 'rows'; sel.rows = empty.id; message = { text: `"${empty.name || 'Unnamed row'}" needs ${empty.name.trim() ? 'at least one source' : 'a name'}.`, bad: true }; return draw() }
  busy = true; message = { text: 'Saving…' }; draw()
  const before = shape(saved)
  try {
    const r = await fetch(FILE, { method: 'PUT', headers: headers(), body: JSON.stringify({ message: 'Update rows and sources from the portal', content: encode(JSON.stringify(setup, null, 2) + '\n'), sha }) })
    if (!r.ok) throw new Error({ 401: 'That access key is not valid.', 403: 'This key cannot save. It needs "Contents: Read and write" for this repository.', 404: 'This key cannot see the repository. Check which repository it was given.', 409: 'Someone changed the settings elsewhere. Reload the page, then make your change again.' }[r.status] || `GitHub did not save this (${r.status}).`)
    sha = (await r.json()).content.sha; saved = JSON.stringify(setup)
    const reinstall = shape(saved) !== before, mine = sha
    message = { text: 'Saved. Rebuilding, about two minutes…' }; busy = false; draw()
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 6000))
      if (sha !== mine) return
      const s = await live('status.json').catch(() => ({}))
      if (s.setup !== mine) continue
      status = s; for (const k in files) delete files[k]
      const bad = Object.entries(s.feeds).filter(([k, v]) => setup.sources[k] && v.error && !setup.sources[k].optional).map(([k]) => setup.sources[k].label)
      message = { text: `Live.${bad.length ? ` Check these sources: ${bad.join(', ')}.` : ''}${reinstall ? ' Reinstall the add-on in Stremio to see the new rows.' : ' Reopen Stremio to see it.'}`, bad: !!bad.length, install: reinstall }
      return draw()
    }
    message = { text: 'Saved, but it is not live yet. Check the Actions page on GitHub.', bad: true }
  } catch (e) { message = { text: e.message, bad: true } }
  busy = false; draw()
}

function askKey(then) {
  const input = h('input', { type: 'password', autocomplete: 'off', required: true }), err = h('p', { class: 'err', role: 'alert' })
  dialog.replaceChildren(h('form', { onsubmit: async e => {
    e.preventDefault(); const k = input.value.trim()
    const r = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers: { authorization: `Bearer ${k}` } }).catch(() => ({}))
    if (!r.ok) { err.textContent = r.status === 401 ? 'GitHub does not recognise this key.' : 'This key cannot see the repository.'; return }
    key = k; localStorage.setItem('hd-key', k); dialog.close(); draw(); then?.()
  } }, h('h2', {}, 'Enter the access key'), h('p', { class: 'soft' }, 'You can look around without it. The key is needed to publish changes, and is stored only in this browser. Anyone with it can change the rows, so share it only at home.'),
  h('label', { class: 'field' }, 'Access key', input), err,
  h('details', {}, h('summary', {}, 'How to create one'), h('ol', {}, h('li', {}, 'Open ', h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, "GitHub's key page"), '.'), h('li', {}, `Under Repository access, choose "Only select repositories" and pick ${repo}.`), h('li', {}, 'Under Permissions, set Contents to "Read and write".'), h('li', {}, 'Generate it and paste it here.'))),
  h('div', { class: 'acts' }, h('button', { class: 'main' }, 'Save key'), h('button', { type: 'button', onclick: () => dialog.close() }, 'Cancel'))))
  dialog.showModal()
}


const filmsOr = type => type === 'channel' ? 'video' : 'film'
const entries = () => Object.entries(setup.sources)
const uses = id => setup.rows.filter(r => r.feeds.includes(id))
const newId = (name, taken) => { const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item'; let id = base, n = 2; while (id in taken) id = `${base}-${n++}`; return id }
const rowIds = () => Object.fromEntries(setup.rows.map(r => [r.id, 1]))
const file = async path => files[path] ??= await live(path).catch(() => null)
const ago = iso => { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 6e4)); return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago` }
const pace = s => ({ page: 'nightly', site: 'nightly', experimenta: 'nightly', bfi: 'nightly', wikipedia: 'weekly', criterion: 'weekly', imdb: 'weekly' })[s.plugin] || 'fixed'
const waiting = (s, st) => s.optional && st?.error && !status.hasYouTubeKey
const num = (label, obj, k, ph) => h('label', {}, label, h('input', { type: 'number', step: 'any', min: 0, placeholder: ph, value: obj[k] ?? '', oninput: e => { if (e.target.value === '') delete obj[k]; else obj[k] = +e.target.value; bars() } }))
function pick(id) { sel[tab] = id; draw(); if (matchMedia('(max-width:860px)').matches) scrollTo(0, 0) }
function addRow(row) { row = { id: newId(row.name, rowIds()), type: 'movie', limit: 100, ...row }; const at = setup.rows.findIndex(r => r.off); setup.rows.splice(at < 0 ? setup.rows.length : at, 0, row); return row }

// Lists
function switchRow(row, on) {
  setup.rows = setup.rows.filter(r => r !== row); if (on) delete row.off; else row.off = true
  const at = setup.rows.findIndex(r => r.off); setup.rows.splice(at < 0 ? setup.rows.length : at, 0, row)
  $('#say').textContent = `${row.name} ${on ? 'added to' : 'removed from'} Stremio`; draw()
}
function grip(row) {
  const shift = d => { const on = setup.rows.filter(r => !r.off), i = on.indexOf(row), j = i + d; if (j < 0 || j >= on.length) return; on.splice(i, 1); on.splice(j, 0, row); setup.rows = [...on, ...setup.rows.filter(r => r.off)]; $('#say').textContent = `${row.name}, position ${j + 1} of ${on.length}`; draw() }
  return h('button', { class: 'grip', 'data-k': 'grip-' + row.id, 'aria-label': `Move ${row.name}. Use the up and down arrow keys`, title: 'Drag to reorder',
    onkeydown: e => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); shift(d) } },
    onpointerdown: e => {
      const el = e.currentTarget.closest('.item'), box = el.parentElement; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); el.classList.add('drag')
      // Moves the neighbour, not the held item: moving that would drop the pointer
      const go = m => { for (const other of box.querySelectorAll('.item')) { if (other === el) continue; const r = other.getBoundingClientRect(); if (m.clientY > r.top && m.clientY < r.bottom) { const below = el.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING; if (below ? m.clientY > r.top + r.height / 2 : m.clientY < r.top + r.height / 2) below ? el.before(other) : el.after(other); break } } }
      const end = () => { el.removeEventListener('pointermove', go); el.classList.remove('drag'); const order = [...box.querySelectorAll('.item')].map(x => x.dataset.id); setup.rows = [...order.map(id => setup.rows.find(r => r.id === id)), ...setup.rows.filter(r => r.off)]; draw() }
      el.addEventListener('pointermove', go); el.addEventListener('pointerup', end, { once: true }); el.addEventListener('pointercancel', end, { once: true })
    } }, '⠿')
}
function rowItem(row) {
  const st = status.rows?.[row.id], n = st && Math.min(st.items, row.limit || Infinity)
  return h('div', { class: `item${sel.rows === row.id ? ' on' : ''}`, 'data-id': row.id }, row.off ? h('span', { class: 'nogrip' }) : grip(row),
    h('button', { class: 'open', 'data-k': 'row-' + row.id, 'aria-current': sel.rows === row.id && 'true', onclick: () => pick(row.id) }, h('span', {}, h('b', {}, row.name || 'Unnamed row'), row.off && row.about && h('small', {}, row.about)), h('span', { class: 'num' }, !st ? 'new' : st.standIn ? 'stand-in' : n.toLocaleString())),
    h('input', { type: 'checkbox', role: 'switch', class: 'sw', 'data-k': 'sw-' + row.id, checked: !row.off, 'aria-label': `Show ${row.name} in Stremio`, onchange: e => switchRow(row, e.target.checked) }))
}
function rowsList() {
  const on = setup.rows.filter(r => !r.off), off = setup.rows.filter(r => r.off)
  return [h('div', { class: 'sec' }, h('h2', {}, `In Stremio (${on.length})`), h('button', { class: 'link', onclick: () => { pick(addRow({ name: 'New row', feeds: [] }).id); detail.querySelector('.title input').select() } }, 'New row')), h('div', {}, on.map(rowItem)),
    off.length > 0 && h('div', { class: 'sec' }, h('h2', {}, `Ready to add (${off.length})`)), h('div', {}, off.map(rowItem))]
}
function sourceItem([id, s]) {
  const st = status.feeds?.[id], u = uses(id).filter(r => !r.off)
  return h('div', { class: `item${sel.sources === id ? ' on' : ''}` }, h('button', { class: 'open', 'data-k': 'src-' + id, 'aria-current': sel.sources === id && 'true', onclick: () => pick(id) }, h('span', {}, h('b', {}, s.label), h('small', {}, u.length ? `In ${u.map(r => r.name).join(', ')}` : s.about || s.url || '')),
    h('span', { class: 'num' }, !st ? 'new' : waiting(s, st) ? 'needs key' : st.usable.toLocaleString(), h('br'), st?.error && !waiting(s, st) ? h('span', { class: 'err' }, st.usedCopy ? 'old copy' : 'not working') : st?.fresh ? `${st.fresh} new` : pace(s))))
}
function sourcesList() {
  const g = s => GROUPS.includes(s.group) ? s.group : 'Yours', all = entries(), shown = all.filter(([, s]) => group === 'All' || g(s) === group), live = shown.filter(([id]) => uses(id).some(r => !r.off)), rest = shown.filter(x => !live.includes(x))
  return [h('div', { class: 'filters', role: 'group', 'aria-label': 'Filter by kind' }, ['All', ...GROUPS.filter(x => all.some(([, s]) => g(s) === x))].map(x => h('button', { class: 'chip', 'data-k': 'g-' + x, 'aria-pressed': String(group === x), onclick: () => { group = x; draw() } }, x))),
    h('div', { class: 'sec' }, h('h2', {}, `In use (${live.length})`), h('button', { class: 'link', onclick: addSource }, 'Add source')), live.map(sourceItem),
    h('div', { class: 'sec' }, h('h2', {}, `Available (${rest.length})`)), rest.map(sourceItem)]
}

// The strip shows titles the way Stremio will
function strip(box, tiles, wide, note, points) {
  let at = -1; const cap = h('div', { class: 'cap soft' }, note)
  const show = (t, i) => { at = at === i ? -1 : i; for (const [n, b] of [...row.children].entries()) b.setAttribute('aria-pressed', String(n === at)); cap.className = 'cap' + (at < 0 ? ' soft' : '')
    if (at < 0) return cap.replaceChildren(note); const p = points?.(t)
    cap.replaceChildren(h('div', {}, h('b', {}, t.title), t.year ? ` ${t.year}` : '', h('div', { class: 'soft' }, t.why)), p ? h('div', { title: Object.entries(DIALS).map(([k, n]) => `${n} ${p.points[k].toFixed(0)}`).join(', ') }, `${p.total.toFixed(0)} points`, h('div', { class: 'pts' }, Object.keys(DIALS).map(k => h('i', { style: { width: `${p.points[k]}%`, background: `var(--${k})` } })))) : '') }
  const row = h('div', { class: `strip${wide ? ' wide' : ''}` }, tiles.map((t, i) => h('button', { 'aria-pressed': 'false', 'aria-label': `${t.title}${t.year ? `, ${t.year}` : ''}`, title: t.title, onclick: () => show(t, i) }, h('span', {}, t.title), h('img', { src: t.img, alt: '', loading: 'lazy', onerror: e => e.target.remove() }), t.added && Date.now() - Date.parse(t.added) < 21 * 864e5 && h('i', {}, 'NEW'))))
  const x = box.querySelector('.strip')?.scrollLeft || 0; box.replaceChildren(row, cap); row.scrollLeft = x
}
const options = (type, skip) => GROUPS.map(g => { const o = entries().filter(([id, s]) => (GROUPS.includes(s.group) ? s.group : 'Yours') === g && media(s) === type && !skip.includes(id)); return o.length > 0 && h('optgroup', { label: g }, o.map(([id, s]) => h('option', { value: id }, s.label))) })
const chooser = (label, k, type, skip, then) => h('select', { class: 'add', 'data-k': k, 'aria-label': label, onchange: e => { then(e.target.value); draw() } }, h('option', { value: '' }, label), options(type, skip))

function rowDetail(row) {
  const box = h('div'), was = JSON.parse(saved).rows.find(r => r.id === row.id), wide = row.type === 'channel', word = filmsOr(row.type), except = row.except || []
  const same = was && status.rows?.[row.id] && JSON.stringify([was.feeds, was.except || []]) === JSON.stringify([row.feeds, except])
  const mix = { ...DEFAULT_MIX, ...row.mix }, equal = (a, b) => Object.keys(DIALS).every(k => a[k] === b[k]), preset = row.order === 'source' ? 'source' : Object.keys(PRESETS).find(p => equal(PRESETS[p], mix)) || 'custom'
  const show = async () => {
    const all = same && await file(`ranking/${row.id}.json`)
    if (all) {
      const scored = all.map(t => ({ ...t, w: weigh(t.raw, row.mix) })).sort(row.order === 'source' ? (a, b) => a.place - b.place : (a, b) => !!a.noPoster - !!b.noPoster || b.w.total - a.w.total)
      return strip(box, scored.slice(0, Math.min(30, row.limit || 30)), wide, `${plural(status.rows[row.id].items, word)} to draw from. Tap one to see why it is here.`, row.order === 'source' ? null : t => t.w)
    }
    const parts = (await Promise.all(row.feeds.map(f => file(`source/${f}.json`)))).filter(Boolean), out = new Map()
    for (let i = 0; i < 30; i++) for (const p of parts) if (p[i] && !out.has(p[i].title + p[i].year)) out.set(p[i].title + p[i].year, p[i])
    if (out.size) strip(box, [...out.values()].slice(0, 30), wide, 'A sample from the sources. The exact order comes after you publish.')
    else box.replaceChildren(h('p', { class: 'empty' }, row.feeds.length ? 'Titles appear here after you publish.' : 'Choose a source to fill this row.'))
  }
  show()
  const setMix = m => { delete row.order; if (equal(m, DEFAULT_MIX)) delete row.mix; else row.mix = { ...m } }
  const still = row.feeds.length > 0 && row.feeds.every(f => pace(setup.sources[f] || {}) === 'fixed'), help = h('p', { class: 'soft', style: { 'margin-top': '7px' } }, HELP[preset], still && mix.fresh > 30 && preset !== 'source' ? ' This row’s sources never change, so New finds has nothing to lift.' : '')
  const drop = (k, id) => { row[k] = row[k].filter(f => f !== id); if (k === 'except' && !row[k].length) delete row[k]; draw() }
  const tag = (id, k) => h('span', { class: `tag${k === 'except' ? ' no' : ''}` }, k === 'except' ? 'Not in ' : '', setup.sources[id]?.label || id, h('button', { 'aria-label': `Remove ${setup.sources[id]?.label}`, onclick: () => drop(k, id) }, '✕'))
  return [h('div', { class: 'title' }, h('input', { type: 'text', 'aria-label': 'Row name', maxlength: 60, value: row.name, oninput: e => { row.name = e.target.value; const b = list.querySelector(`[data-id="${row.id}"] b`); if (b) b.textContent = row.name; bars() } })),
    row.about && h('p', { class: 'soft' }, row.about), box,
    h('div', { class: 'block' }, h('h3', {}, 'Sources'), h('div', { class: 'line' }, row.feeds.map(f => tag(f, 'feeds')), chooser('Add a source', 'add-' + row.id, row.type, [...row.feeds, ...except], id => row.feeds.push(id)), except.map(f => tag(f, 'except')), row.feeds.length > 0 && chooser('Leave out titles from', 'not-' + row.id, row.type, [...row.feeds, ...except], id => { row.except = [...except, id] })),
      !setup.rows.some(r => r === row && was) && !row.feeds.length && h('p', { style: { 'margin-top': '8px' } }, h('button', { class: 'link', onclick: () => { row.type = wide ? 'movie' : 'channel'; if (row.type === 'channel') { row.pages = true; delete row.limit } else { delete row.pages; row.limit = 100 } draw() } }, wide ? 'Make it a film row instead' : 'Make it a video row instead'))),
    h('div', { class: 'block' }, h('h3', {}, 'Order'), h('div', { class: 'seg', role: 'group', 'aria-label': 'Order' }, [...Object.keys(PRESETS), 'source'].map(p => h('button', { class: 'chip', 'data-k': 'p-' + p, 'aria-pressed': String(preset === p), onclick: () => { if (p === 'source') { row.order = 'source'; delete row.mix } else setMix(PRESETS[p]); draw() } }, p === 'source' ? 'Source’s own order' : p))), help,
      h('details', { open: preset === 'custom' }, h('summary', {}, 'Fine-tune'), h('div', { class: 'dials' }, Object.entries(DIALS).map(([k, name]) => { const out = h('output', {}, mix[k]); return h('label', {}, name, h('input', { type: 'range', min: 0, max: 100, step: 5, value: mix[k], style: { '--c': `var(--${k})` }, oninput: e => { mix[k] = +e.target.value; out.textContent = mix[k]; setMix(mix); bars(); show() }, onchange: () => { for (const b of detail.querySelectorAll('.seg button')) b.setAttribute('aria-pressed', 'false'); help.textContent = HELP.custom } }), out) })), !row.pages && h('div', { class: 'grid', style: { 'margin-top': '6px' } }, num('Most titles to show', row, 'limit', 'All')))),
    h('div', { class: 'acts' }, h('button', { class: row.off ? 'main' : '', onclick: () => switchRow(row, row.off) }, row.off ? 'Add to Stremio' : 'Remove from Stremio'), h('button', { class: 'link bad', onclick: () => { if (confirm(`Delete the row "${row.name}"? Its sources stay.`)) { setup.rows = setup.rows.filter(r => r !== row); sel.rows = null; draw() } } }, 'Delete row'))]
}
const summary = f => [f.genre, f.types?.length > 1 ? 'films and shorts' : 'features', f.minRating && `rated ${f.minRating}+`, (f.minVotes || f.maxVotes) && `${f.minVotes ? f.minVotes.toLocaleString() : 'up'}${f.maxVotes ? ` to ${f.maxVotes.toLocaleString()}` : '+'} votes`, f.minRuntime && `${f.minRuntime}+ min`, f.maxRuntime && `under ${f.maxRuntime} min`, f.minYear && `from ${f.minYear}`, f.maxYear && `until ${f.maxYear}`].filter(Boolean).join(', ')
function sourceDetail(id, s) {
  const st = status.feeds?.[id], box = h('div'), film = media(s) === 'movie', urls = [s.url || s.source || []].flat().filter(u => /^https:/.test(u))
  file(`source/${id}.json`).then(t => t?.length ? strip(box, t, !film, `${st.usable.toLocaleString()} in use, from ${plural(st.found, film ? 'film' : 'video')} found. ${{ nightly: 'Read every night.', weekly: 'Read every week.', fixed: 'A saved list that stays the same.' }[pace(s)]}`) : box.replaceChildren(h('p', { class: 'empty' }, waiting(s, st) ? 'Waiting for the YouTube key.' : st ? 'No titles to show.' : 'Titles appear here after you publish.')))
  return [h('div', { class: 'title' }, h('input', { type: 'text', 'aria-label': 'Source name', maxlength: 80, value: s.label, oninput: e => { s.label = e.target.value; bars() } })), s.about && h('p', { class: 'soft' }, s.about), st?.error && !waiting(s, st) && h('p', { class: 'err' }, `${st.error}.${st.usedCopy ? ' Using the last good copy.' : ''}`), box,
    h('div', { class: 'block' }, h('h3', {}, 'Use in'), h('div', { class: 'line' }, setup.rows.filter(r => r.type === media(s) && (!r.off || r.feeds.includes(id))).map(r => h('button', { class: 'chip', 'data-k': 'u-' + r.id, 'aria-pressed': String(r.feeds.includes(id)), onclick: () => { if (r.feeds.includes(id)) r.feeds = r.feeds.filter(f => f !== id); else { r.feeds.push(id); if (r.except) { r.except = r.except.filter(f => f !== id); if (!r.except.length) delete r.except } } draw() } }, r.name, r.off ? ' (off)' : '')),
      h('button', { class: 'chip add', onclick: () => { const r = addRow({ name: s.label.slice(0, 60), type: media(s), feeds: [id], ...(!film && { pages: true, limit: undefined }) }); tab = 'rows'; pick(r.id) } }, 'New row from this'))),
    s.plugin === 'page' && h('label', { class: 'field' }, 'Link', h('input', { type: 'url', value: s.url, oninput: e => { s.url = e.target.value.trim(); bars() } })),
    s.plugin === 'list' && h('label', { class: 'field' }, 'Titles, one per line', h('textarea', { value: s.text, oninput: e => { s.text = e.target.value; bars() } })),
    film && h('div', { class: 'block' }, h('h3', {}, 'Limits'), h('p', { class: 'soft' }, summary(s.filter || {})), h('details', {}, h('summary', {}, 'Change limits'), limits(s))),
    st?.missed > 0 && h('details', {}, h('summary', {}, `${st.missed.toLocaleString()} not recognised`), h('p', { class: 'soft' }, st.unmatched.slice(0, 60).join('; '))),
    s.plugin !== 'page' && urls.length > 0 && h('p', { class: 'block' }, urls.slice(0, 6).map((u, i) => [i ? ', ' : 'From ', h('a', { href: u, target: '_blank', rel: 'noopener' }, urls.length > 1 ? decodeURIComponent(u.split('/').pop()).replaceAll('_', ' ') : new URL(u).hostname.replace(/^(www|en)\./, ''))])),
    h('div', { class: 'acts' }, h('button', { class: 'link bad', style: { 'padding-left': '0' }, onclick: () => {
      const sole = uses(id).filter(r => r.feeds.length === 1)
      if (!confirm(`Delete the source "${s.label}"?${sole.length ? ` This leaves ${sole.map(r => `"${r.name}"`).join(', ')} empty.` : ''}`)) return
      delete setup.sources[id]; for (const r of setup.rows) { r.feeds = r.feeds.filter(f => f !== id); if (r.except) { r.except = r.except.filter(f => f !== id); if (!r.except.length) delete r.except } } sel.sources = null; draw()
    } }, 'Delete source'))]
}
function limits(s) {
  s.filter ??= { types: ['movie'] }; const f = s.filter
  return h('div', { class: 'grid' }, h('label', {}, 'Include', h('select', { onchange: e => { f.types = e.target.value === 'all' ? ALL : ['movie']; bars() } }, h('option', { value: 'movie', selected: f.types.length === 1 }, 'Feature films'), h('option', { value: 'all', selected: f.types.length > 1 }, 'Films and shorts'))),
    s.plugin === 'imdb' && h('label', {}, 'Genre', h('select', { onchange: e => { if (e.target.value) f.genre = e.target.value; else delete f.genre; bars() } }, GENRES.map(g => h('option', { value: g, selected: g === (f.genre || '') }, g || 'Any')))),
    num('Lowest rating', f, 'minRating', 'Any'), num('Fewest votes', f, 'minVotes', 'Any'), num('Most votes', f, 'maxVotes', 'Any'), num('Shortest, minutes', f, 'minRuntime', 'Any'), num('Longest, minutes', f, 'maxRuntime', 'Any'), num('From year', f, 'minYear', 'Any'), num('To year', f, 'maxYear', 'Any'))
}
function addSource() {
  const draft = { plugin: 'page', label: '', filter: { types: ['movie'] } }, area = h('div'), err = h('p', { class: 'err', role: 'alert' }), row = h('input', { type: 'checkbox', checked: true })
  const fill = () => { area.replaceChildren(draft.plugin === 'page' ? h('label', { class: 'field' }, 'Link to a list, article or festival programme', h('input', { type: 'url', placeholder: 'https://', value: draft.url || '', oninput: e => { draft.url = e.target.value.trim() } })) : draft.plugin === 'list' ? h('label', { class: 'field' }, 'Titles with years, or IMDb links, one per line', h('textarea', { placeholder: 'Stalker (1979)\nUdaan (2010)', value: draft.text || '', oninput: e => { draft.text = e.target.value } })) : h('p', { class: 'soft' }, 'Takes the 300 best-rated films that fit your limits.'), draft.plugin === 'imdb' ? limits(draft) : '') }
  fill()
  dialog.replaceChildren(h('form', { novalidate: true, onsubmit: e => {
    e.preventDefault(); draft.label = draft.label.trim()
    err.textContent = !draft.label ? 'Give the source a name.' : draft.plugin === 'page' && !/^https:\/\/[^/]+\.[^/]+/.test(draft.url || '') ? 'Enter a full link starting with https://' : draft.plugin === 'list' && !(draft.text || '').trim() ? 'Paste at least one title.' : draft.plugin === 'imdb' && !draft.filter.minVotes ? 'Set the fewest votes, such as 5000. Otherwise unknown titles take over.' : ''
    if (err.textContent) return
    const s = { plugin: draft.plugin, label: draft.label, group: 'Yours', ...(draft.plugin === 'page' && { url: draft.url }), ...(draft.plugin === 'list' && { text: draft.text }), filter: draft.filter }
    const id = newId(s.label, setup.sources); setup.sources[id] = s
    if (row.checked) addRow({ name: s.label.slice(0, 60), feeds: [id] })
    dialog.close(); group = 'All'; tab = 'sources'; pick(id)
  } }, h('h2', {}, 'Add a source'), h('label', { class: 'field' }, 'Kind', h('select', { onchange: e => { draft.plugin = e.target.value; fill() } }, h('option', { value: 'page' }, 'Web page'), h('option', { value: 'list' }, 'Paste a list'), h('option', { value: 'imdb' }, 'IMDb search'))),
  h('label', { class: 'field' }, 'Name', h('input', { type: 'text', maxlength: 80, oninput: e => { draft.label = e.target.value } })), area, h('label', { class: 'check' }, row, 'Also create a row for it'), err, h('div', { class: 'acts' }, h('button', { class: 'main' }, 'Add source'), h('button', { type: 'button', onclick: () => dialog.close() }, 'Cancel'))))
  dialog.showModal()
}

function bars() {
  const c = changed(); bar.hidden = !c && !message
  if (bar.hidden) return
  const reinstall = c && shape(JSON.stringify(setup)) !== shape(saved)
  bar.replaceChildren(...[h('span', {}, c && !busy && !message?.bad ? `Not published yet${reinstall ? '. Needs a reinstall in Stremio' : ''}` : message?.text || ''), message?.install && !c && h('a', { href: ADDON.href.replace(/^https?:/, 'stremio:') }, 'Open in Stremio'),
    c && h('button', { disabled: busy, onclick: () => { setup = JSON.parse(saved); message = null; draw() } }, 'Undo'), c && h('button', { class: 'main', disabled: busy, onclick: publish }, 'Publish'), !c && message && !/…$/.test(message.text) && h('button', { onclick: () => { message = null; bars() } }, 'Dismiss')].filter(Boolean))
}
function draw() {
  const k = document.activeElement?.dataset?.k, wideScreen = matchMedia('(min-width:861px)').matches
  for (const b of document.querySelectorAll('nav button')) if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current')
  $('#key').textContent = key ? 'Forget key' : 'Enter key'
  let item = tab === 'rows' ? setup.rows.find(r => r.id === sel.rows) : setup.sources[sel.sources]
  if (!item && wideScreen) { sel[tab] = tab === 'rows' ? setup.rows[0]?.id : entries()[0]?.[0]; item = tab === 'rows' ? setup.rows[0] : setup.sources[sel.sources] }
  const y = list.scrollTop, fx = list.querySelector('.filters')?.scrollLeft || 0
  list.replaceChildren(...[(tab === 'rows' ? rowsList() : sourcesList()), h('p', { class: 'foot' }, status.builtAt ? `Rebuilt ${ago(status.builtAt)}. ` : '', h('a', { href: ADDON.href.replace(/^https?:/, 'stremio:') }, 'Install in Stremio'))].flat(2).filter(Boolean)); list.scrollTop = y; const f = list.querySelector('.filters'); if (f) f.scrollLeft = fx
  detail.hidden = !item; document.body.classList.toggle('deep', !!item)
  if (item) detail.replaceChildren(...[h('button', { class: 'link back', style: { 'padding-left': '0' }, onclick: () => pick(null) }, `‹ ${tab === 'rows' ? 'Rows' : 'Sources'}`), ...(tab === 'rows' ? rowDetail(item) : sourceDetail(sel.sources, item))].filter(Boolean))
  if (k) document.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true })
  bars()
}
for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => { if (setup) { tab = b.dataset.tab; if (matchMedia('(max-width:860px)').matches) sel[tab] = null; draw() } })
$('#key').addEventListener('click', () => { if (!key) return askKey(); if (confirm('Forget the access key on this device?')) { forget(); draw() } })
addEventListener('beforeunload', e => { if (changed()) e.preventDefault() })
load().then(draw).catch(e => { $('#key').textContent = key ? 'Forget key' : 'Enter key'; list.replaceChildren(h('div', { class: 'empty' }, h('p', { class: 'err' }, e.message), h('button', { style: { 'margin-top': '10px' }, onclick: () => location.reload() }, 'Try again'))) })
