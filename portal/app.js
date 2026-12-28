import { weigh, DEFAULT_MIX } from './rank.mjs'
const [owner, repo] = location.hostname.endsWith('.github.io') ? [location.hostname.split('.')[0], location.pathname.split('/')[1]] : ['utkarshch', 'household-discovery']
const FILE = `https://api.github.com/repos/${owner}/${repo}/contents/config/setup.json`
const ADDON = new URL('../manifest.json', location.href)
const $ = s => document.querySelector(s), list = $('#list'), bar = $('#bar'), dialog = $('#dialog')
// Every piece of text goes in as text, never as HTML: film titles come from other people's websites
const detail = document.createElement('section'); detail.id = 'detail'; detail.tabIndex = -1; detail.setAttribute('aria-label', 'Open row or source')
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
const HELP = { Balanced: 'Good ones first, reshuffled a little every night.', 'Top rated': 'Highest ratings first. The order rarely changes.', 'New finds first': 'Titles found in the last three weeks lead.', 'Different every night': 'A new mix each day, whatever the rating.', source: 'Exactly as the source lists them.', custom: 'Your own mix of the dials below.' }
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
const pace = s => ({ page: 'nightly', site: 'nightly', experimenta: 'nightly', bfi: 'nightly', wikipedia: 'weekly', criterion: 'weekly', imdb: 'weekly' })[s.plugin] || 'saved list'
const waiting = (s, st) => s.optional && st?.error && !status.hasYouTubeKey
const num = (label, obj, k, ph) => h('label', {}, label, h('input', { type: 'number', step: 'any', min: 0, placeholder: ph, value: obj[k] ?? '', oninput: e => { if (e.target.value === '') delete obj[k]; else obj[k] = +e.target.value; bars() } }))
function pick(id) {
  const from = sel[tab]; sel[tab] = id; draw()
  if (!id) return document.querySelector(`[data-k="${tab === 'rows' ? 'row' : 'src'}-${CSS.escape(from || '')}"]`)?.focus({ preventScroll: true })
  if (document.activeElement === document.body) detail.focus({ preventScroll: true }) // its card has become the band
  const r = detail.getBoundingClientRect(); if (r.top < 60 || r.bottom > innerHeight) scrollBy({ top: r.height > innerHeight - 80 || r.top < 60 ? r.top - 64 : r.bottom - innerHeight + 16, behavior: calm.matches ? 'instant' : 'smooth' })
  if (!calm.matches) detail.animate([{ opacity: 0, translate: '0 -8px' }, { opacity: 1, translate: '0' }], { duration: 220, easing: 'cubic-bezier(.23,1,.32,1)' })
}
function addRow(row) { row = { id: newId(row.name, rowIds()), type: 'movie', limit: 100, ...row }; const at = setup.rows.findIndex(r => r.off); setup.rows.splice(at < 0 ? setup.rows.length : at, 0, row); return row }

// Overview: poster shelves or a list, for both rows and sources. The open one unfolds in place.
let look = localStorage.getItem('kc-look') || 'posters', openFilm = null
const calm = matchMedia('(prefers-reduced-motion:reduce)')
const span = y => !y ? '' : y[0] === y[1] ? String(y[0]) : `${y[0]} to ${y[1]}`
const shownCount = row => { const st = status.rows?.[row.id]; return st && Math.min(st.items, row.limit || Infinity) }
function switchRow(row, on) {
  setup.rows = setup.rows.filter(r => r !== row); if (on) delete row.off; else row.off = true
  const at = setup.rows.findIndex(r => r.off); setup.rows.splice(at < 0 ? setup.rows.length : at, 0, row)
  $('#say').textContent = `${row.name} ${on ? 'added to' : 'removed from'} Stremio`; draw()
}
function grip(row) {
  const shift = d => { const on = setup.rows.filter(r => !r.off), i = on.indexOf(row), j = i + d; if (j < 0 || j >= on.length) return; on.splice(i, 1); on.splice(j, 0, row); setup.rows = [...on, ...setup.rows.filter(r => r.off)]; $('#say').textContent = `${row.name}, position ${j + 1} of ${on.length}`; draw() }
  return h('button', { class: 'grip', 'data-k': 'grip-' + row.id, 'aria-label': `Move ${row.name}. Use the arrow keys`, title: 'Drag to reorder',
    onkeydown: e => { const d = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); shift(d) } },
    onpointerdown: e => {
      const el = e.currentTarget.closest('.item'), box = el.parentElement; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); el.classList.add('drag')
      // Moves the neighbour, not the held item: moving that would drop the pointer
      const go = m => { for (const other of box.querySelectorAll('.item')) {
        if (other === el) continue
        const r = other.getBoundingClientRect(); if (m.clientY < r.top || m.clientY > r.bottom || m.clientX < r.left || m.clientX > r.right) continue
        const past = Math.abs(r.top - el.getBoundingClientRect().top) < 4 ? m.clientX > r.left + r.width / 2 : m.clientY > r.top + r.height / 2, after = !!(el.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING)
        if (after === past) { const all = [...box.querySelectorAll('.item')], a = all.indexOf(el), b = all.indexOf(other); for (const x of after ? all.slice(a + 1, b + 1) : all.slice(b, a).reverse()) after ? el.before(x) : el.after(x) } break
      } }
      const end = () => { el.removeEventListener('pointermove', go); el.classList.remove('drag'); const order = [...box.querySelectorAll('.item')].map(x => x.dataset.id); setup.rows = [...order.map(id => setup.rows.find(r => r.id === id)), ...setup.rows.filter(r => r.off)]; draw() }
      el.addEventListener('pointermove', go); el.addEventListener('pointerup', end, { once: true }); el.addEventListener('pointercancel', end, { once: true })
    } }, '⠿')
}
const img = src => h('img', { src, alt: '', loading: 'lazy', draggable: 'false', onerror: e => e.target.remove() })
const thumb = src => h('span', { class: 'thumb' }, src && img(src))
const shelf = (st, wide) => h('span', { class: `shelf${wide ? ' wide' : ''}` }, (st?.covers || []).map(img))
const heading = (text, ...more) => h('div', { class: 'sec' }, h('h2', {}, text), more)
const viewButtons = () => h('div', { class: 'views', role: 'group', 'aria-label': 'View' }, [['posters', 'Posters'], ['list', 'List']].map(([v, name]) => h('button', { 'data-k': 'view-' + v, 'aria-pressed': String(look === v), onclick: () => { look = v; localStorage.setItem('kc-look', v); draw() } }, name)))
const filters = (all, now, set, label) => h('div', { class: 'filters', role: 'group', 'aria-label': label }, ['All', ...all].map(x => h('button', { 'data-k': 'g-' + x, 'aria-pressed': String(now === x), onclick: () => { set(x); draw() } }, x)))
// One line of figures: what is in a row or source
const figures = (n, word, st) => !st ? 'New, publish to fill it' : [plural(n, word), st.imdb && `IMDb ${st.imdb}`, st.length && `about ${st.length}`].filter(Boolean).join(', ')
const withBand = (items, id, inside) => items.flatMap(([key, el]) => key === id ? (inside ? [el, detail] : [detail]) : [el])

function rowItem(row) {
  const st = status.rows?.[row.id], word = filmsOr(row.type), on = !row.off, sw = h('input', { type: 'checkbox', role: 'switch', class: 'sw', 'data-k': 'sw-' + row.id, checked: on, 'aria-label': `Show ${row.name} in Stremio`, onchange: e => switchRow(row, e.target.checked) })
  const cls = `item${sel.rows === row.id ? ' on' : ''}`, open = { class: 'open', 'data-k': 'row-' + row.id, 'aria-expanded': String(sel.rows === row.id), onclick: () => pick(sel.rows === row.id ? null : row.id) }, name = h('b', {}, row.name || 'Unnamed row'), src = row.feeds.map(f => setup.sources[f]?.label).filter(Boolean).join(', ')
  if (look === 'list') return h('div', { class: cls + ' lined', 'data-id': row.id }, on ? grip(row) : h('span'), h('button', open, thumb(st?.covers?.[0]), h('span', { class: 'c1' }, name, h('small', {}, row.about || src)), h('span', { class: 'c2' }, src), h('span', { class: 'n' }, st ? shownCount(row).toLocaleString() : 'new'), h('span', { class: 'n' }, st?.imdb || st?.length || ''), h('span', { class: 'n c3' }, span(st?.years))), sw)
  if (on) return h('div', { class: cls + ' small', 'data-id': row.id }, h('button', open, thumb(st?.covers?.[0]), h('span', { class: 'c1' }, name, h('small', {}, st ? plural(shownCount(row), word) : 'new'))), h('span', { class: 'side' }, grip(row), sw))
  return h('div', { class: cls + ' big', 'data-id': row.id }, h('button', open, shelf(st, row.type === 'channel'), h('span', { class: 'c1' }, name, h('small', {}, row.about || src), h('small', { class: 'fig' }, figures(shownCount(row), word, st)))), h('button', { class: 'plus', 'data-k': 'sw-' + row.id, 'aria-label': `Add ${row.name} to Stremio`, onclick: () => switchRow(row, true) }, 'Add'))
}
const listHead = (a, b) => look === 'list' && h('div', { class: 'lined head', 'aria-hidden': 'true' }, h('span'), h('span', { class: 'open' }, h('span', { class: 'thumb' }), h('span', { class: 'c1' }, 'Name'), h('span', { class: 'c2' }, a), h('span', { class: 'n' }, 'Titles'), h('span', { class: 'n' }, 'IMDb'), h('span', { class: 'n c3' }, 'Years')), h('span', { class: `end${b ? '' : ' short'}` }, b))
let mood = 'All'
function rowsList() {
  const on = setup.rows.filter(r => !r.off), off = setup.rows.filter(r => r.off), g = r => r.group || 'Yours', moods = [...new Set(off.map(g))]; if (!moods.includes(mood)) mood = 'All'
  const ready = off.filter(r => mood === 'All' || g(r) === mood), id = sel.rows, lines = look === 'list', pairs = l => l.map(r => [r.id, rowItem(r)])
  return [heading(`In Stremio (${on.length})`, h('button', { class: 'link', onclick: () => { pick(addRow({ name: 'New row', feeds: [] }).id); detail.querySelector('.title input').select() } }, 'New row'), viewButtons()), listHead('Sources', ''), h('div', { id: 'live', class: look }, lines ? withBand(pairs(on), id, true) : on.map(rowItem)), !lines && on.some(r => r.id === id) && detail,
    off.length > 0 && heading(`Ready to add (${off.length})`, filters(moods, mood, x => { mood = x; if (!setup.rows.some(r => r.id === sel.rows && !r.off)) sel.rows = null }, 'Filter by kind')), h('div', { id: 'ready', class: look }, withBand(pairs(ready), id, lines))]
}
function sourceItem([id, s]) {
  const st = status.feeds?.[id], u = uses(id).filter(r => !r.off), word = filmsOr(media(s)), wait = waiting(s, st), where = u.length ? `In ${u.map(r => r.name).join(', ')}` : ''
  const state = wait ? 'Needs the YouTube key' : st?.error ? (st.usedCopy ? 'Using an old copy' : 'Not working') : '', warn = state && !wait
  const open = { class: 'open', 'data-k': 'src-' + id, 'aria-expanded': String(sel.sources === id), onclick: () => pick(sel.sources === id ? null : id) }, cls = `item${sel.sources === id ? ' on' : ''}`, name = h('b', {}, s.label), about = s.about || s.url || ''
  if (look === 'list') return h('div', { class: cls + ' lined' }, h('span'), h('button', open, thumb(st?.covers?.[0]), h('span', { class: 'c1' }, name, h('small', {}, about)), h('span', { class: 'c2' }, where || 'Not used yet'), h('span', { class: 'n' }, st ? st.usable.toLocaleString() : 'new'), h('span', { class: 'n' }, st?.imdb || st?.length || ''), h('span', { class: 'n c3' }, span(st?.years))), h('span', { class: `end${warn ? ' err' : ''}` }, warn ? 'check' : pace(s)))
  return h('div', { class: cls + ' big' }, h('button', open, shelf(st, word === 'video'), h('span', { class: 'c1' }, name, h('small', {}, where || about), h('small', { class: `fig${warn ? ' err' : ''}` }, state || `${figures(st?.usable, word, st)}${st ? `, ${pace(s)}` : ''}${st?.fresh ? `, ${st.fresh} new` : ''}`))))
}
function sourcesList() {
  const g = s => GROUPS.includes(s.group) ? s.group : 'Yours', all = entries(), shown = all.filter(([, s]) => group === 'All' || g(s) === group), live = shown.filter(([id]) => uses(id).some(r => !r.off)), rest = shown.filter(x => !live.includes(x)), pairs = l => withBand(l.map(e => [e[0], sourceItem(e)]), sel.sources, look === 'list')
  return [heading(`In use (${live.length})`, h('button', { class: 'link', onclick: addSource }, 'Add source'), viewButtons()), filters(GROUPS.filter(x => all.some(([, s]) => g(s) === x)), group, x => { group = x; sel.sources = null }, 'Filter by kind'), listHead('Used in', 'Read'), h('div', { class: look }, pairs(live)),
    heading(`Available (${rest.length})`), h('div', { class: look }, pairs(rest))]
}

// The open band: posters lead, and travel to their new places when the order or sources change
const about = (st, n, word) => { const and = new Intl.ListFormat('en-GB'), c = and.format(st?.countries || []), g = and.format(st?.genres || []).toLowerCase(); return !st ? '' : [[plural(n, word), n < st.items && `from ${st.items.toLocaleString()}`].filter(Boolean).join(' ') + [st.imdb && `, average IMDb ${st.imdb}`, st.length && `, typically ${st.length}`, st.years && `, ${span(st.years)}`].filter(Boolean).join(''), g && `mostly ${g}`, c && `mainly from ${c}`].filter(Boolean).join('. ').replace(/\. m/g, '. M') + '.' }
const web = t => t.id ? `https://web.stremio.com/#/detail/movie/${t.id}/${t.id}` : `https://web.stremio.com/#/detail/channel/ytv-${t.yt}`
const slide = (track, d) => track.scrollBy({ left: d * track.clientWidth * .8, behavior: calm.matches ? 'instant' : 'smooth' })
function titles(box, tiles, wide, note) {
  const key = t => t.id || t.yt, keys = tiles.map(key); let track = box.querySelector('.track'); const left = track?.scrollLeft || 0, was = new Map([...track?.children || []].map(e => [e.dataset.t, e.getBoundingClientRect().left])), before = track?.dataset.order, order = keys.join()
  if (openFilm === null || (openFilm && !keys.includes(openFilm)) || (before && before !== order && openFilm)) openFilm = keys[0]
  const film = t => { const k = key(t), up = openFilm === k, fresh = t.added && Date.now() - Date.parse(t.added) < 21 * 864e5
    return h('div', { class: `film${up ? ' up' : ''}`, 'data-t': k }, h('button', { 'aria-expanded': String(up), 'aria-label': `${t.title}${t.year ? `, ${t.year}` : ''}`, 'data-k': 'film-' + k, onclick: () => { openFilm = up ? '' : k; titles(box, tiles, wide, note); const b = box.querySelector(`[data-k="film-${CSS.escape(k)}"]`), f = b.parentElement, tr = f.parentElement; b.focus({ preventScroll: true }); if (f.offsetLeft < tr.scrollLeft || f.offsetLeft + f.offsetWidth > tr.scrollLeft + tr.clientWidth) tr.scrollTo({ left: f.offsetLeft - 24, behavior: calm.matches ? 'instant' : 'smooth' }); if (!up && !calm.matches) f.querySelector('.plot').animate([{ opacity: 0, translate: '-10px' }, { opacity: 1, translate: '0' }], { duration: 200, easing: 'cubic-bezier(.23,1,.32,1)' }) } },
      h('span', { class: 'pic' }, h('span', {}, t.title), img(t.img.replace('/poster/small/', '/poster/medium/'))), h('b', {}, t.title), h('small', {}, t.imdb ? [h('strong', {}, `IMDb ${t.imdb}`), t.year && `, ${t.year}`] : [t.length, t.year].filter(Boolean).join(', '), fresh && h('i', {}, 'New'))),
      up && h('div', { class: 'plot' }, h('h3', {}, t.title), h('p', { class: 'by' }, [t.year, t.length, t.by].filter(Boolean).join(', ')), t.imdb && h('p', { class: 'rate' }, `IMDb ${t.imdb}`), t.plot && h('p', { class: 'text' }, t.plot), h('p', { class: 'go' }, h('a', { href: web(t), target: '_blank', rel: 'noopener' }, 'Open in Stremio'), h('a', { href: t.id ? `https://www.imdb.com/title/${t.id}/` : `https://www.youtube.com/watch?v=${t.yt}`, target: '_blank', rel: 'noopener' }, t.id ? 'IMDb' : 'YouTube')))) }
  track = h('div', { class: `track${wide ? ' wide' : ''}`, 'data-order': order, tabindex: '-1' }, tiles.map(film))
  box.replaceChildren(track, h('div', { class: 'under' }, h('small', {}, note), h('span', { class: 'arrows' }, h('button', { 'aria-label': 'Earlier titles', onclick: () => slide(track, -1) }, '‹'), h('button', { 'aria-label': 'More titles', onclick: () => slide(track, 1) }, '›'))))
  track.scrollLeft = before === order ? left : 0
  if (!was.size || before === order || calm.matches) return
  for (const e of track.children) { const x = e.getBoundingClientRect().left; if (x > innerWidth) break; const from = was.get(e.dataset.t), d = from - x
    if (from == null) e.animate([{ opacity: 0, scale: .95 }, { opacity: 1, scale: 1 }], { duration: 220, easing: 'cubic-bezier(.23,1,.32,1)' }); else if (Math.abs(d) > 1) e.animate([{ translate: `${Math.max(-1400, Math.min(1400, d))}px` }, { translate: '0' }], { duration: 300, easing: 'cubic-bezier(.77,0,.175,1)' }) }
}
const options = (type, skip) => GROUPS.map(g => { const o = entries().filter(([id, s]) => (GROUPS.includes(s.group) ? s.group : 'Yours') === g && media(s) === type && !skip.includes(id)); return o.length > 0 && h('optgroup', { label: g }, o.map(([id, s]) => h('option', { value: id }, s.label))) })
const chooser = (label, k, body, then) => h('select', { class: 'add', 'data-k': k, 'aria-label': label, onchange: e => { then(e.target.value); draw() } }, h('option', { value: '' }, label), body)
const kept = { id: null, box: null, tune: false } // the posters survive a redraw, so they can move instead of blinking
const boxFor = (id, wide) => { if (kept.id !== id) { kept.id = id; kept.box = h('div', { class: `films${wide ? ' wide' : ''}` }); kept.tune = false; openFilm = null } else kept.tune = detail.querySelector('details')?.open ?? kept.tune; return kept.box }
const closer = () => h('button', { class: 'close', 'aria-label': 'Close', title: 'Close', onclick: () => pick(null) }, '✕')
const chip = (text, sub, go, off, label) => h('span', { class: 'chip' }, h('button', { onclick: go }, text, sub && h('small', {}, ` ${sub}`)), h('button', { 'aria-label': label, onclick: off }, '✕'))
const fold = (label, open, body) => h('details', { open }, h('summary', {}, label), body)

function rowDetail(row) {
  const box = boxFor('row-' + row.id, row.type === 'channel'), was = JSON.parse(saved).rows.find(r => r.id === row.id), wide = row.type === 'channel', word = filmsOr(row.type), except = row.except || [], st = status.rows?.[row.id]
  const same = was && st && JSON.stringify([was.feeds, was.except || []]) === JSON.stringify([row.feeds, except])
  const mix = { ...DEFAULT_MIX, ...row.mix }, equal = (a, b) => Object.keys(DIALS).every(k => a[k] === b[k]), preset = row.order === 'source' ? 'source' : Object.keys(PRESETS).find(p => equal(PRESETS[p], mix)) || 'custom'
  const show = async () => {
    const all = same && await file(`ranking/${row.id}.json`)
    if (all) {
      const scored = all.map(t => ({ ...t, w: weigh(t.raw, row.mix) })).sort(row.order === 'source' ? (a, b) => a.place - b.place : (a, b) => !!a.noPoster - !!b.noPoster || b.w.total - a.w.total)
      return titles(box, scored.slice(0, Math.min(100, row.limit || 100)), wide, 'In tonight’s order')
    }
    const lists = (await Promise.all(row.feeds.map(f => file(`source/${f}.json`)))).filter(Boolean), out = new Map()
    for (let i = 0; i < 30; i++) for (const p of lists) if (p[i] && !out.has(p[i].title + p[i].year)) out.set(p[i].title + p[i].year, p[i])
    if (out.size) titles(box, [...out.values()].slice(0, 30), wide, 'A sample. The exact order comes after you publish')
    else box.replaceChildren(h('p', { class: 'none' }, row.feeds.length ? 'Titles appear here after you publish.' : 'Choose a source to fill this row.'))
  }
  show()
  const setMix = m => { delete row.order; if (equal(m, DEFAULT_MIX)) delete row.mix; else row.mix = { ...m } }
  const still = row.feeds.length > 0 && row.feeds.every(f => pace(setup.sources[f] || {}) === 'saved list')
  const drop = (k, id) => { row[k] = row[k].filter(f => f !== id); if (k === 'except' && !row[k].length) delete row[k]; draw() }
  const used = (id, k) => { const s = setup.sources[id] || { label: id }, f = status.feeds?.[id]; return chip(k === 'except' ? `Not in ${s.label}` : s.label, k === 'feeds' && f ? f.usable.toLocaleString() : '', () => { tab = 'sources'; group = 'All'; pick(id) }, () => drop(k, id), `Remove ${s.label}`) }
  const order = h('select', { 'data-k': 'order', 'aria-label': 'Order', title: HELP[preset], onchange: e => { const p = e.target.value; if (p === 'source') { row.order = 'source'; delete row.mix } else if (p !== 'custom') setMix(PRESETS[p]); draw() } }, [...Object.keys(PRESETS), 'source', ...(preset === 'custom' ? ['custom'] : [])].map(p => h('option', { value: p, selected: p === preset }, p === 'source' ? 'Source’s own order' : p === 'custom' ? 'Your own mix' : p)))
  return [h('div', { class: 'title' }, h('input', { type: 'text', 'aria-label': 'Row name', maxlength: 60, value: row.name, oninput: e => { row.name = e.target.value; const b = list.querySelector(`[data-id="${row.id}"] b`); if (b) b.textContent = row.name; bars() } }), order,
      row.off ? h('button', { class: 'main', 'data-k': 'live', onclick: () => switchRow(row, true) }, 'Add to Stremio') : h('button', { 'data-k': 'live', onclick: () => switchRow(row, false) }, 'Remove from Stremio'), closer()),
    h('p', { class: 'sum' }, row.about && `${row.about}. `, about(st, st && shownCount(row), word)),
    box,
    h('div', { class: 'line' }, row.feeds.map(f => used(f, 'feeds')), except.map(f => used(f, 'except')), chooser('Add a source', 'add-' + row.id, options(row.type, [...row.feeds, ...except]), id => row.feeds.push(id)), row.feeds.length > 0 && chooser('Leave out titles from', 'not-' + row.id, options(row.type, [...row.feeds, ...except]), id => { row.except = [...except, id] }),
      !was && !row.feeds.length && h('button', { class: 'link', onclick: () => { row.type = wide ? 'movie' : 'channel'; if (row.type === 'channel') { row.pages = true; delete row.limit } else { delete row.pages; row.limit = 100 } draw() } }, wide ? 'Make it a film row instead' : 'Make it a video row instead'),
    fold('Fine-tune', kept.tune, [h('p', {}, HELP[preset], still && mix.fresh > 30 && preset !== 'source' ? ' This row’s sources never change, so New finds has nothing to lift.' : ''), h('div', { class: 'dials' }, Object.entries(DIALS).map(([k, name]) => { const out = h('output', {}, mix[k]); return h('label', {}, name, h('input', { type: 'range', min: 0, max: 100, step: 5, value: mix[k], 'data-k': 'dial-' + k, oninput: e => { mix[k] = +e.target.value; out.textContent = mix[k]; setMix(mix); bars(); show() }, onchange: () => draw() }), out) })),
      h('div', { class: 'grid' }, !row.pages && num('Most titles to show', row, 'limit', 'All')), h('button', { class: 'link bad', onclick: () => { if (confirm(`Delete the row "${row.name}"? Its sources stay.`)) { setup.rows = setup.rows.filter(r => r !== row); sel.rows = null; draw() } } }, 'Delete row')]))]
}
const summary = f => [f.genre, f.types?.length > 1 ? 'films and shorts' : 'features', f.minRating && `rated ${f.minRating}+`, (f.minVotes || f.maxVotes) && `${f.minVotes ? f.minVotes.toLocaleString() : 'up'}${f.maxVotes ? ` to ${f.maxVotes.toLocaleString()}` : '+'} votes`, f.minRuntime && `${f.minRuntime}+ min`, f.maxRuntime && `under ${f.maxRuntime} min`, f.minYear && `from ${f.minYear}`, f.maxYear && `until ${f.maxYear}`].filter(Boolean).join(', ')
function sourceDetail(id, s) {
  const st = status.feeds?.[id], box = boxFor('src-' + id, media(s) === 'channel'), film = media(s) === 'movie', urls = [s.url || s.source || []].flat().filter(u => /^https:/.test(u)), inside = uses(id)
  file(`source/${id}.json`).then(t => t?.length ? titles(box, t, !film, t.length < st.usable ? `${t.length} of ${st.usable.toLocaleString()}, best and newest first` : 'Best and newest first') : box.replaceChildren(h('p', { class: 'none' }, waiting(s, st) ? 'Waiting for the YouTube key.' : st ? 'No titles to show.' : 'Titles appear here after you publish.')))
  const use = (rid, on) => { const r = setup.rows.find(r => r.id === rid); if (!on) r.feeds = r.feeds.filter(f => f !== id); else { r.feeds.push(id); if (r.except) { r.except = r.except.filter(f => f !== id); if (!r.except.length) delete r.except } } }
  const free = off => setup.rows.filter(r => r.type === media(s) && !r.feeds.includes(id) && !!r.off === off).map(r => h('option', { value: r.id }, r.name))
  return [h('div', { class: 'title' }, h('input', { type: 'text', 'aria-label': 'Source name', maxlength: 80, value: s.label, oninput: e => { s.label = e.target.value; bars() } }), h('button', { onclick: () => { const r = addRow({ name: s.label.slice(0, 60), type: media(s), feeds: [id], ...(!film && { pages: true, limit: undefined }) }); tab = 'rows'; pick(r.id) } }, 'New row from this'), closer()),
    h('p', { class: 'sum' }, s.about && `${s.about}. `, about(st, st?.usable, film ? 'film' : 'video'), ` ${{ nightly: 'Read every night', weekly: 'Read every week', 'saved list': 'A saved list' }[pace(s)]}`, s.plugin !== 'page' && urls.length > 0 && [' from ', urls.slice(0, 6).map((u, i) => [i ? ', ' : '', h('a', { href: u, target: '_blank', rel: 'noopener' }, urls.length > 1 ? decodeURIComponent(u.split('/').pop()).replaceAll('_', ' ') : new URL(u).hostname.replace(/^(www|en)\./, ''))])], '.'),
    st?.error && !waiting(s, st) && h('p', { class: 'warn' }, `${st.error}.${st.usedCopy ? ' Using the last good copy.' : ''}`),
    box,
    h('div', { class: 'line' }, inside.length > 0 && h('span', {}, 'Used in'), inside.map(r => chip(r.name, r.off ? 'not added' : '', () => { tab = 'rows'; pick(r.id) }, () => { use(r.id, false); draw() }, `Stop using it in ${r.name}`)), chooser('Use in a row', 'use', [['In Stremio', free(false)], ['Ready to add', free(true)]].map(([l, o]) => o.length > 0 && h('optgroup', { label: l }, o)), rid => use(rid, true)),
    fold('Settings', !st || kept.tune, [s.plugin === 'page' && h('label', { class: 'field' }, 'Link', h('input', { type: 'url', value: s.url, oninput: e => { s.url = e.target.value.trim(); bars() } })),
      s.plugin === 'list' && h('label', { class: 'field' }, 'Titles, one per line', h('textarea', { value: s.text, oninput: e => { s.text = e.target.value; bars() } })),
      film ? [h('p', {}, `Takes ${summary(s.filter || {})}.`), limits(s)] : h('div', { class: 'grid' }, num('Shortest, minutes', s, 'minMinutes', 'Any'), num('Longest, minutes', s, 'maxMinutes', 'Any')),
      st?.missed > 0 && h('p', {}, `${plural(st.missed, 'title')} not recognised: ${st.unmatched.slice(0, 40).join('; ')}`),
      h('button', { class: 'link bad', onclick: () => {
        const sole = uses(id).filter(r => r.feeds.length === 1)
        if (!confirm(`Delete the source "${s.label}"?${sole.length ? ` This leaves ${sole.map(r => `"${r.name}"`).join(', ')} empty.` : ''}`)) return
        delete setup.sources[id]; for (const r of setup.rows) { r.feeds = r.feeds.filter(f => f !== id); if (r.except) { r.except = r.except.filter(f => f !== id); if (!r.except.length) delete r.except } } sel.sources = null; draw()
      } }, 'Delete source')]))]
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
  const k = document.activeElement?.dataset?.k, y = scrollY, x = detail.querySelector('.track')?.scrollLeft, fx = list.querySelector('.filters')?.scrollLeft || 0
  for (const b of document.querySelectorAll('nav button')) if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current')
  $('#key').textContent = key ? 'Forget key' : 'Enter key'
  const item = tab === 'rows' ? setup.rows.find(r => r.id === sel.rows) : setup.sources[sel.sources]
  if (item) detail.replaceChildren(...(tab === 'rows' ? rowDetail(item) : sourceDetail(sel.sources, item)).filter(Boolean))
  list.replaceChildren(...[(tab === 'rows' ? rowsList() : sourcesList()), h('p', { class: 'foot' }, status.builtAt ? `Rebuilt ${ago(status.builtAt)}. ` : '', h('a', { href: ADDON.href.replace(/^https?:/, 'stremio:') }, 'Install in Stremio'))].flat(2).filter(Boolean))
  const f = list.querySelector('.filters'), t = detail.querySelector('.track'); if (f) f.scrollLeft = fx; if (t && x) t.scrollLeft = x
  scrollTo({ top: y, behavior: 'instant' })
  if (k) document.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true })
  bars()
}
for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => { if (setup) { tab = b.dataset.tab; sel[tab] = null; draw(); scrollTo(0, 0) } })
$('#key').addEventListener('click', () => { if (!key) return askKey(); if (confirm('Forget the access key on this device?')) { forget(); draw() } })
addEventListener('keydown', e => { if (e.key === 'Escape' && !dialog.open && setup && sel[tab] && !/^(SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) pick(null) })
addEventListener('beforeunload', e => { if (changed()) e.preventDefault() })
// Opens on the first ready-made row, so there is something to discover straight away
load().then(() => { sel.rows = setup.rows.find(r => r.off)?.id || null; draw() }).catch(e => { $('#key').textContent = key ? 'Forget key' : 'Enter key'; list.replaceChildren(h('div', { class: 'empty' }, h('p', { class: 'err' }, e.message), h('button', { style: { 'margin-top': '10px' }, onclick: () => location.reload() }, 'Try again'))) })
