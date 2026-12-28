import { weigh, DEFAULT_MIX } from './rank.mjs'
const [owner, repo] = location.hostname.endsWith('.github.io') ? [location.hostname.split('.')[0], location.pathname.split('/')[1]] : ['utkarshch', 'household-discovery']
const FILE = `https://api.github.com/repos/${owner}/${repo}/contents/config/setup.json`
const ADDON = new URL('../manifest.json', location.href)
const $ = s => document.querySelector(s), main = $('#main'), bar = $('#bar'), dialog = $('#dialog')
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
  el.append(...kids.flat().filter(x => x != null && x !== false)); return el
}
const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`
const DIALS = { quality: ['Quality', 'Favours higher ratings and stronger recommendations'], agreement: ['Agreement', 'Favours titles picked by several sources'], fresh: ['New finds', 'Lifts titles a source added in the last three weeks'], shuffle: ['Shuffle', 'Reorders every night, so the row keeps changing'] }
const KINDS = { page: 'Web page, read every night', list: 'Pasted list', imdb: 'IMDb search', saved: 'Saved list', hackertube: 'HackerTube', hackernews: 'Hacker News', bfi: 'Web page, read every night', experimenta: 'Web page, read every night' }
const VIDEO = new Set(['hackertube', 'hackernews']), ALL = ['movie', 'tvMovie', 'short', 'tvShort', 'tvSpecial', 'video']
const GENRES = ['', 'Action', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Music', 'Musical', 'Mystery', 'Romance', 'Sci-Fi', 'Sport', 'Thriller', 'War', 'Western']
let key = localStorage.getItem('hd-key') || '', setup, saved, sha, status = {}, tab = 'rows', open = null, message = null, busy = false
const rankings = {}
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
  if (empty) { message = { text: `"${empty.name || 'Unnamed row'}" needs ${empty.name.trim() ? 'at least one source' : 'a name'}.`, bad: true }; return draw() }
  busy = true; message = { text: 'Saving…' }; draw()
  const shape = s => JSON.stringify(JSON.parse(s).rows.filter(r => !r.off).map(r => [r.id, r.name])), before = shape(saved)
  try {
    const r = await fetch(FILE, { method: 'PUT', headers: headers(), body: JSON.stringify({ message: 'Update rows and sources from the portal', content: encode(JSON.stringify(setup, null, 2) + '\n'), sha }) })
    if (!r.ok) throw new Error({ 401: 'That access key is not valid.', 403: 'This key cannot save. It needs "Contents: Read and write" for this repository.', 404: 'This key cannot see the repository. Check which repository it was given.', 409: 'Someone changed the settings elsewhere. Reload the page, then make your change again.' }[r.status] || `GitHub did not save this (${r.status}).`)
    sha = (await r.json()).content.sha; saved = JSON.stringify(setup)
    const reinstall = shape(saved) !== before, mine = sha
    message = { text: 'Saved. Reading the sources and rebuilding, usually about two minutes…' }; busy = false; draw()
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 6000))
      if (sha !== mine) return
      const s = await live('status.json').catch(() => ({}))
      if (s.setup !== mine) continue
      status = s; for (const k in rankings) delete rankings[k]
      const bad = Object.entries(s.feeds).filter(([k, v]) => setup.sources[k] && v.error && !setup.sources[k].optional).map(([k]) => setup.sources[k].label)
      message = { text: `Live.${bad.length ? ` Check these sources: ${bad.join(', ')}.` : ''}${reinstall ? ' Row names or order changed, so remove and reinstall the add-on in Stremio.' : ' Stremio shows it the next time it reloads.'}`, bad: !!bad.length, install: reinstall }
      return draw(false)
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
  } }, h('h2', {}, 'Enter the access key'), h('p', { class: 'note' }, 'You can look around without it. The key is needed to publish changes, and is stored only in this browser. Anyone with it can change the rows, so share it only at home.'),
  h('label', { class: 'field' }, 'Access key', input), err,
  h('details', {}, h('summary', {}, 'How to create one'), h('ol', {}, h('li', {}, 'Open ', h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, "GitHub's key page"), '.'), h('li', {}, `Under Repository access, choose "Only select repositories" and pick ${repo}.`), h('li', {}, 'Under Permissions, set Contents to "Read and write".'), h('li', {}, 'Generate it and paste it here.'))),
  h('div', { class: 'actions' }, h('button', { class: 'main' }, 'Save key'), h('button', { type: 'button', onclick: () => dialog.close() }, 'Cancel'))))
  dialog.showModal()
}

const num = (label, obj, k, ph) => h('label', {}, label, h('input', { type: 'number', step: 'any', min: 0, placeholder: ph, value: obj[k] ?? '', oninput: e => { if (e.target.value === '') delete obj[k]; else obj[k] = +e.target.value; bars() } }))
const newId = (name, taken) => { const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item'; let id = base, n = 2; while (id in taken) id = `${base}-${n++}`; return id }
function move(i, d) { const [r] = setup.rows.splice(i, 1); setup.rows.splice(i + d, 0, r); draw(); const c = main.querySelectorAll('.card')[i + d]; (c.querySelector(d < 0 ? '.up:enabled' : '.down:enabled') || c.querySelector('.move button:enabled'))?.focus() }

function rowCard(row, i) {
  const st = status.rows?.[row.id], isOpen = open === row.id
  const count = row.off ? 'Hidden in Stremio' : !st ? 'Not published yet' : st.standIn ? `Showing "${st.name}" until the YouTube key is added` : plural(Math.min(st.items, row.limit || Infinity), row.type === 'channel' ? 'video' : 'film') + (row.limit && st.items > row.limit ? ` from ${st.items.toLocaleString()} candidates` : '')
  return h('section', { class: `card${row.off ? ' off' : ''}` }, h('div', { class: 'head' },
    h('div', { class: 'move' }, h('button', { class: 'up', 'aria-label': `Move ${row.name} up`, disabled: i === 0, onclick: () => move(i, -1) }, '▲'), h('button', { class: 'down', 'aria-label': `Move ${row.name} down`, disabled: i === setup.rows.length - 1, onclick: () => move(i, 1) }, '▼')),
    h('div', { class: 'name' }, h('input', { type: 'text', 'aria-label': 'Row name', maxlength: 60, value: row.name, oninput: e => { row.name = e.target.value; bars() } }), h('div', { class: 'small' }, count)),
    h('button', { 'aria-expanded': String(isOpen), onclick: () => { open = isOpen ? null : row.id; draw() } }, isOpen ? 'Close' : 'Edit')), isOpen && rowBody(row))
}
function rowBody(row) {
  const list = h('div'), mix = { ...DEFAULT_MIX, ...row.mix }
  const picks = Object.entries(setup.sources).filter(([, s]) => media(s) === row.type)
  const show = async () => {
    if (!(row.id in rankings)) { list.replaceChildren(h('p', { class: 'note' }, 'Loading…')); rankings[row.id] = await live(`ranking/${row.id}.json`).catch(() => null) }
    const all = rankings[row.id]
    if (!all) return list.replaceChildren(h('p', { class: 'note' }, 'The ranking appears once this row is published.'))
    const scored = all.map(t => ({ ...t, ...weigh(t.raw, row.mix) }))
    scored.sort(row.order === 'source' ? (a, b) => a.place - b.place : (a, b) => !!a.noPoster - !!b.noPoster || b.total - a.total)
    list.replaceChildren(h('ol', { class: 'rank' }, scored.slice(0, Math.min(25, row.limit || 25)).map((t, n) => h('li', { class: row.type === 'channel' && 'wide' }, h('span', { class: 'n' }, n + 1), h('img', { src: t.img, alt: '', loading: 'lazy' }),
      h('div', { class: 't' }, h('strong', {}, t.title), t.year ? ` ${t.year}` : '', t.added && t.raw.fresh > 0 && h('span', { class: 'new' }, 'NEW'), h('div', { class: 'small' }, t.why)),
      row.order === 'source' ? h('span') : h('div', { title: Object.keys(DIALS).map(k => `${DIALS[k][0]} ${t.points[k].toFixed(0)}`).join(', ') }, h('div', { class: 'pts' }, t.total.toFixed(0)), h('div', { class: 'stack' }, Object.keys(DIALS).map(k => h('i', { style: { width: `${t.points[k]}%`, background: `var(--${k})` } }))))))))
  }
  show()
  const setMix = () => { row.mix = { ...mix }; if (Object.keys(DEFAULT_MIX).every(k => mix[k] === DEFAULT_MIX[k])) delete row.mix; bars(); show() }
  return h('div', { class: 'body' }, h('h3', {}, 'Sources in this row'), h('p', { class: 'small' }, 'Include shows a source’s titles. Exclude removes them from this row, even if another source has them.'),
    picks.length ? picks.map(([id, s]) => h('label', { class: 'pick' }, h('span', {}, s.label), h('select', { onchange: e => {
      row.feeds = row.feeds.filter(f => f !== id); row.except = (row.except || []).filter(f => f !== id)
      if (e.target.value === 'use') row.feeds.push(id); if (e.target.value === 'skip') row.except.push(id)
      if (!row.except.length) delete row.except; bars()
    } }, [['', 'Not used'], ['use', 'Include'], ['skip', 'Exclude']].map(([v, t]) => h('option', { value: v, selected: v === (row.feeds.includes(id) ? 'use' : row.except?.includes(id) ? 'skip' : '') }, t))))) : h('p', { class: 'note' }, 'Add a source first.'),
    h('h3', {}, 'Ranking'),
    h('div', { class: 'grid' }, h('label', {}, 'Order', h('select', { onchange: e => { if (e.target.value === 'source') row.order = 'source'; else delete row.order; draw() } }, h('option', { value: '', selected: row.order !== 'source' }, 'By the dials'), h('option', { value: 'source', selected: row.order === 'source' }, "Source's order"))), !row.pages && num('Most titles to show', row, 'limit', 'All')),
    row.order !== 'source' && h('div', { class: 'dials', style: { 'margin-top': '14px' } }, Object.entries(DIALS).map(([k, [name, help]]) => { const out = h('span', {}, mix[k]); return h('label', {}, h('b', {}, name, out), h('input', { type: 'range', min: 0, max: 100, step: 5, value: mix[k], style: { '--c': `var(--${k})` }, oninput: e => { mix[k] = +e.target.value; out.textContent = mix[k]; setMix() } }), h('span', { class: 'small' }, help)) })),
    h('h3', {}, 'Today’s ranking'), h('p', { class: 'small' }, 'Moving a dial previews the new order here. Source changes show up after you publish.'), list,
    h('div', { class: 'actions' }, h('button', { onclick: () => { if (row.off) delete row.off; else row.off = true; draw() } }, row.off ? 'Show in Stremio' : 'Hide from Stremio'), h('button', { class: 'bad', onclick: () => { if (confirm(`Delete the row "${row.name}"? Its sources stay.`)) { setup.rows = setup.rows.filter(r => r !== row); open = null; draw() } } }, 'Delete row')))
}
function sourceCard([id, s]) {
  const st = status.feeds?.[id], isOpen = open === id, used = setup.rows.filter(r => r.feeds.includes(id)).map(r => r.name), film = media(s) === 'movie'
  const needsKey = s.optional && st?.error && !status.hasYouTubeKey
  const facts = !st ? 'Not read yet. Publish to try it.' : needsKey ? 'Waiting for the YouTube key' : `${st.usable.toLocaleString()} of ${plural(st.found, 'title')} in use`
  return h('section', { class: 'card' }, h('div', { class: 'head' }, h('div', { class: 'name' }, h('input', { type: 'text', 'aria-label': 'Source name', maxlength: 80, value: s.label, oninput: e => { s.label = e.target.value; bars() } }), h('div', { class: 'small' }, `${KINDS[s.plugin] || s.plugin} · ${facts}`), st?.error && !needsKey && h('div', { class: 'small err' }, `${st.error}.${st.usedCopy ? ' Using the last good copy.' : ''}`)), h('button', { 'aria-expanded': String(isOpen), onclick: () => { open = isOpen ? null : id; draw() } }, isOpen ? 'Close' : 'Edit')),
    isOpen && h('div', { class: 'body' }, h('p', { class: 'small' }, used.length ? `Used in: ${used.join(', ')}` : 'Not used in any row'), /^https:/.test(s.url || s.source || '') && h('p', { class: 'small' }, h('a', { href: s.url || s.source, target: '_blank', rel: 'noopener' }, s.url || s.source)),
      s.plugin === 'page' && h('label', { class: 'field' }, 'Link', h('input', { type: 'url', value: s.url, oninput: e => { s.url = e.target.value.trim(); bars() } })),
      s.plugin === 'list' && h('label', { class: 'field' }, 'Titles, one per line', h('textarea', { value: s.text, oninput: e => { s.text = e.target.value; bars() } })),
      film && [h('h3', {}, 'Limits'), limits(s)],
      st && film && h('p', { class: 'small' }, `${st.found} found, ${st.filtered || 0} outside the limits, ${st.unmatched?.length || 0} not recognised.`),
      st?.unmatched?.length > 0 && h('details', {}, h('summary', {}, 'Titles not recognised'), h('p', { class: 'small' }, st.unmatched.slice(0, 60).join('; '))),
      h('div', { class: 'actions' }, h('button', { class: 'bad', onclick: () => {
        const sole = setup.rows.filter(r => r.feeds.length === 1 && r.feeds[0] === id)
        if (!confirm(`Delete the source "${s.label}"?${sole.length ? ` This leaves ${sole.map(r => `"${r.name}"`).join(', ')} without any source.` : ''}`)) return
        delete setup.sources[id]; for (const r of setup.rows) { r.feeds = r.feeds.filter(f => f !== id); if (r.except) { r.except = r.except.filter(f => f !== id); if (!r.except.length) delete r.except } } open = null; draw()
      } }, 'Delete source'))))
}
function limits(s) {
  s.filter ??= { types: ['movie'] }; const f = s.filter
  return h('div', { class: 'grid' }, h('label', {}, 'Include', h('select', { onchange: e => { f.types = e.target.value === 'all' ? ALL : ['movie']; bars() } }, h('option', { value: 'movie', selected: f.types.length === 1 }, 'Feature films'), h('option', { value: 'all', selected: f.types.length > 1 }, 'Films and shorts'))),
    s.plugin === 'imdb' && h('label', {}, 'Genre', h('select', { onchange: e => { if (e.target.value) f.genre = e.target.value; else delete f.genre; bars() } }, GENRES.map(g => h('option', { value: g, selected: g === (f.genre || '') }, g || 'Any')))),
    num('Lowest rating', f, 'minRating', 'Any'), num('Fewest votes', f, 'minVotes', 'Any'), num('Most votes', f, 'maxVotes', 'Any'), num('Shortest, minutes', f, 'minRuntime', 'Any'), num('Longest, minutes', f, 'maxRuntime', 'Any'), num('From year', f, 'minYear', 'Any'), num('To year', f, 'maxYear', 'Any'))
}
function addSource() {
  const draft = { plugin: 'page', label: '', filter: { types: ['movie'] } }, area = h('div'), err = h('p', { class: 'err', role: 'alert' }), row = h('input', { type: 'checkbox', checked: true })
  const fill = () => { area.replaceChildren(draft.plugin === 'page' ? h('label', { class: 'field' }, 'Link to a list, article or festival programme', h('input', { type: 'url', placeholder: 'https://', value: draft.url || '', oninput: e => { draft.url = e.target.value.trim() } })) : draft.plugin === 'list' ? h('label', { class: 'field' }, 'Titles with years, or IMDb links, one per line', h('textarea', { placeholder: 'Stalker (1979)\nUdaan (2010)', value: draft.text || '', oninput: e => { draft.text = e.target.value } })) : h('p', { class: 'note' }, 'Takes the 300 best-rated films that fit your limits.'), draft.plugin === 'imdb' ? limits(draft) : '') }
  fill()
  dialog.replaceChildren(h('form', { novalidate: true, onsubmit: e => {
    e.preventDefault(); draft.label = draft.label.trim()
    err.textContent = !draft.label ? 'Give the source a name.' : draft.plugin === 'page' && !/^https:\/\/[^/]+\.[^/]+/.test(draft.url || '') ? 'Enter a full link starting with https://' : draft.plugin === 'list' && !(draft.text || '').trim() ? 'Paste at least one title.' : draft.plugin === 'imdb' && !draft.filter.minVotes ? 'Set the fewest votes, such as 5000. Otherwise unknown titles take over.' : ''
    if (err.textContent) return
    const s = { plugin: draft.plugin, label: draft.label, ...(draft.plugin === 'page' && { url: draft.url }), ...(draft.plugin === 'list' && { text: draft.text }), filter: draft.filter }
    const id = newId(s.label, setup.sources); setup.sources[id] = s
    if (row.checked) setup.rows.push({ id: newId(s.label, Object.fromEntries(setup.rows.map(r => [r.id, 1]))), type: 'movie', name: s.label.slice(0, 60), feeds: [id], limit: 100 })
    dialog.close(); draw()
  } }, h('h2', {}, 'Add a source'), h('label', { class: 'field' }, 'Kind', h('select', { onchange: e => { draft.plugin = e.target.value; fill() } }, h('option', { value: 'page' }, 'Web page'), h('option', { value: 'list' }, 'Paste a list'), h('option', { value: 'imdb' }, 'IMDb search'))),
  h('label', { class: 'field' }, 'Name', h('input', { type: 'text', maxlength: 80, oninput: e => { draft.label = e.target.value } })), area, h('label', { class: 'check' }, row, 'Also create a row for it'), err, h('div', { class: 'actions' }, h('button', { class: 'main' }, 'Add source'), h('button', { type: 'button', onclick: () => dialog.close() }, 'Cancel'))))
  dialog.showModal()
}
function addRow(type) { const row = { id: newId('new-row', Object.fromEntries(setup.rows.map(r => [r.id, 1]))), type, name: 'New row', feeds: [], limit: 100 }; setup.rows.push(row); open = row.id; draw(); const c = [...main.querySelectorAll('.card')].at(-1); c.scrollIntoView({ block: 'start' }); c.querySelector('.name input').select() }

function bars() {
  const c = changed(); bar.hidden = !c && !message
  if (bar.hidden) return
  bar.replaceChildren(...[h('span', {}, c && !busy && !message?.bad ? 'You have unpublished changes.' : message?.text || ''), message?.install && !c && h('a', { href: ADDON.href.replace(/^https?:/, 'stremio:') }, 'Open in Stremio'),
    c && h('button', { class: 'main', disabled: busy, onclick: publish }, 'Publish'), c && h('button', { disabled: busy, onclick: () => { setup = JSON.parse(saved); message = null; open = null; draw() } }, 'Undo all'), !c && message && !/…$/.test(message.text) && h('button', { onclick: () => { message = null; bars() } }, 'Dismiss')].filter(Boolean))
}
function draw() {
  for (const b of document.querySelectorAll('nav button')) b.toggleAttribute('aria-current', b.dataset.tab === tab)
  $('#key').textContent = key ? 'Forget access key' : 'Enter access key'
  main.replaceChildren(...(tab === 'rows' ? [h('div', { class: 'top' }, h('p', { class: 'note' }, 'These rows appear in Stremio, in this order.'), h('div', { class: 'head' }, h('button', { onclick: () => addRow('movie') }, 'Add film row'), h('button', { onclick: () => addRow('channel') }, 'Add video row'))), ...setup.rows.map(rowCard)]
    : [h('div', { class: 'top' }, h('p', { class: 'note' }, 'Where titles come from. A source only shows up in Stremio when a row uses it.'), h('button', { class: 'main', onclick: addSource }, 'Add a source')), ...Object.entries(setup.sources).map(sourceCard)]))
  if (status.builtAt) main.append(h('p', { class: 'small' }, `Last rebuilt ${new Date(status.builtAt).toLocaleString()}`))
  bars()
}
for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => { if (setup) { tab = b.dataset.tab; open = null; draw() } })
$('#key').addEventListener('click', () => { if (!key) return askKey(); if (confirm('Forget the access key on this device?')) { forget(); draw() } })
addEventListener('beforeunload', e => { if (changed()) e.preventDefault() })
load().then(draw).catch(e => { $('#key').textContent = key ? 'Forget access key' : 'Enter access key'; main.replaceChildren(h('p', { class: 'err' }, e.message), h('button', { onclick: () => location.reload() }, 'Try again')) })
