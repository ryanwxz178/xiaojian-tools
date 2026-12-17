'use strict'

// Keep rotation and per-cent allocation aligned with products/miniapp/rotation.js.
// 费用以整数分处理。最大余数法保证每笔费用分完，合计恰好等于账单。
function allocate(total, minutes) {
  const sum = minutes.reduce((a, b) => a + b, 0)
  const shares = minutes.map(n => Math.floor(total * n / sum))
  const order = minutes.map((n, i) => ({ i, rest: total * n % sum }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i)
  const unassigned = total - shares.reduce((a, b) => a + b, 0)
  for (let i = 0; i < unassigned; i++) shares[order[i].i]++
  return shares
}

function amount(value, label) {
  const raw = String(value).trim()
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(raw)) throw Error(label + '应为 0 至 9999.99 元，最多两位小数')
  return Math.round(Number(raw) * 100)
}

function integer(value, max, label, min = 1) {
  const raw = String(value).trim()
  if (!/^\d+$/.test(raw) || Number(raw) < min || Number(raw) > max) {
    throw Error(label + '请填 ' + min + ' 至 ' + max + ' 的整数')
  }
  return Number(raw)
}

function money(cents) {
  return (cents / 100).toFixed(2)
}

// 先均衡上场次数和等待时间。按场选搭档，优先减少重复搭档，其次减少重复对手。
function arrange(names, courts, count) {
  const players = names.map((name, i) => ({ name, i, games: 0, last: -1 }))
  const matrix = () => players.map(() => players.map(() => 0))
  const mates = matrix(), rivals = matrix()
  const rounds = []
  for (let round = 0; round < count; round++) {
    const order = players.slice().sort((a, b) => a.games - b.games || a.last - b.last || a.i - b.i)
    const waiting = order.slice(courts * 4).map(p => p.name)
    let active = order.slice(0, courts * 4).map(p => p.i)
    const matches = []
    while (active.length) {
      const a = active[0]
      let best = Infinity, pick
      for (const b of active.slice(1)) {
        const others = active.filter(n => n !== a && n !== b)
        for (let i = 0; i < others.length; i++) {
          for (let j = i + 1; j < others.length; j++) {
            const c = others[i], d = others[j]
            const score = 1000 * (mates[a][b] + mates[c][d]) +
              rivals[a][c] + rivals[a][d] + rivals[b][c] + rivals[b][d]
            if (score < best) {
              best = score
              pick = [a, b, c, d]
            }
          }
        }
      }
      const [, b, c, d] = pick
      for (const [s, t] of [[a, b], [c, d]]) mates[s][t] = ++mates[t][s]
      for (const s of [a, b]) {
        for (const t of [c, d]) rivals[s][t] = ++rivals[t][s]
      }
      pick.forEach(i => { players[i].games++; players[i].last = round })
      active = active.filter(n => !pick.includes(n))
      matches.push({ court: matches.length + 1,
        left: names[a] + ' / ' + names[b], right: names[c] + ' / ' + names[d] })
    }
    rounds.push({ no: round + 1, matches, waiting: waiting.join('、') })
  }
  return { players, rounds }
}

function costs(input) {
  const courts = integer(input.courts, 6, '场地数')
  const count = integer(input.count, 40, '轮数')
  const duration = integer(input.minutes, 90, '每轮分钟')
  if (count * duration > 720) throw Error('活动总时长请控制在 12 小时内')
  const courtFee = Math.round(amount(input.hourly, '每片场地时价') * courts * duration * count / 60)
  const shuttleFee = integer(input.used, 500, '用球数', 0) * amount(input.unit, '单球价格')
  return { courts, count, duration, courtFee, shuttleFee }
}

function roster(value) {
  return value.trim().split(/[\s，,、；;]+/).filter(Boolean)
}

function plan(input) {
  const names = roster(input.names)
  if (names.length < 4 || names.length > 24) throw Error('请填写 4 至 24 位球友')
  if (new Set(names).size !== names.length) throw Error('昵称有重复，请加序号区分')
  if (names.some(n => n.length > 12 || /[\/\u0000-\u001f\u202a-\u202e\u2066-\u2069]/u.test(n))) {
    throw Error('昵称限 12 个字符，请勿使用斜杠或控制符')
  }
  const { courts, count, duration, courtFee, shuttleFee } = costs(input)
  if (courts * 4 > names.length) throw Error('双打每片场地需要 4 人，请减少场地或增加球友')
  if (courts * 4 * count < names.length) throw Error('有人无法上场，请增加轮数')
  const { players, rounds } = arrange(names, courts, count)
  const minutes = players.map(p => p.games * duration)
  const rent = allocate(courtFee, minutes), shuttles = allocate(shuttleFee, minutes)
  const bills = players.map((p, i) => ({
    name: p.name, minutes: minutes[i], games: p.games,
    rent: money(rent[i]), shuttles: money(shuttles[i]), total: money(rent[i] + shuttles[i])
  }))
  return {
    bills, rounds, minutes: count * duration, courts, duration,
    courtFee: money(courtFee), shuttleFee: money(shuttleFee), total: money(courtFee + shuttleFee)
  }
}

function shareText(p) {
  return [
    '羽毛球双打 · ' + p.courts + ' 片场地 · 每轮 ' + p.duration + ' 分钟',
    ...p.rounds.map(r => '第' + r.no + '轮\n' +
      r.matches.map(m => m.court + ' 号场  ' + m.left + ' vs ' + m.right).join('\n') +
      (r.waiting ? '\n轮休  ' + r.waiting : '')),
    '按上场时长分摊 · 场租 ¥' + p.courtFee + ' + 用球 ¥' + p.shuttleFee + ' = ¥' + p.total,
    ...p.bills.map(b => b.name + '  ' + b.games + ' 轮 · ' + b.minutes + ' 分钟  场租 ¥' +
      b.rent + '  球费 ¥' + b.shuttles + '  合计 ¥' + b.total)
  ].join('\n')
}

const byId = id => document.getElementById(id)
const demo = { names: '小北 阿洛 夏天 青禾 云杉 小米', courts: '1', count: '6',
  minutes: '15', hourly: '60', used: '3', unit: '8' }
const read = () => Object.fromEntries(Object.keys(demo).map(key => [key, byId(key).value]))
let download

function node(tag, text = '', style = '') {
  const element = document.createElement(tag)
  element.textContent = text
  if (style) element.className = style
  return element
}

function reset() {
  if (download) URL.revokeObjectURL(download)
  download = null
  byId('save').removeAttribute('href')
  byId('result').hidden = byId('notice').hidden = true
  byId('rounds').replaceChildren()
  byId('bills').replaceChildren()
  const input = read()
  byId('people').textContent = roster(input.names).length + ' 人'
  const estimate = byId('estimate')
  try {
    const { count, duration, courtFee, shuttleFee } = costs(input)
    estimate.replaceChildren(count * duration + ' 分钟 · 预计合计',
      node('strong', '¥' + money(courtFee + shuttleFee)))
  } catch {
    estimate.textContent = '填好场次和费用后显示合计'
  }
}

function view(id) {
  for (const button of document.querySelectorAll('.views button')) {
    const target = button.getAttribute('aria-controls')
    button.setAttribute('aria-pressed', String(id === target))
    byId(target).hidden = id !== target
  }
}

function render(p) {
  byId('summary').textContent = p.bills.length + ' 人 · ' + p.rounds.length + ' 轮 · 合计 ¥' + p.total
  byId('breakdown').textContent = '场租 ¥' + p.courtFee + '  ·  用球 ¥' + p.shuttleFee
  for (const r of p.rounds) {
    const line = node('div', '', 'round')
    line.append(node('strong', '第 ' + r.no + ' 轮'))
    if (r.waiting) line.append(node('span', '轮休　' + r.waiting, 'waiting'))
    byId('rounds').append(line)
    for (const match of r.matches) {
      const row = node('div', '', 'match')
      row.append(node('span', match.court + ' 号场'), node('b', match.left),
        node('span', 'VS', 'versus'), node('b', match.right))
      byId('rounds').append(row)
    }
  }
  const table = node('table')
  table.setAttribute('aria-label', '按上场时间分摊费用，单位为元')
  const head = table.createTHead().insertRow()
  for (const title of ['球友', '分钟', '场租', '球费', '合计']) head.append(node('th', title))
  const body = table.createTBody()
  for (const bill of p.bills) {
    const row = body.insertRow()
    for (const key of ['name', 'minutes', 'rent', 'shuttles', 'total']) row.insertCell().textContent = bill[key]
  }
  byId('bills').append(table, node('p', '金额单位为元，按每人计划上场时长分摊。', 'caption'))
  view('rounds')
  download = URL.createObjectURL(new Blob([shareText(p)], {type: 'text/plain;charset=utf-8'}))
  byId('save').href = download
  const result = byId('result')
  result.hidden = false
  result.focus({ preventScroll: true })
  result.scrollIntoView({ block: 'start' })
}

byId('workbench').addEventListener('input', reset)
byId('workbench').addEventListener('submit', event => {
  event.preventDefault()
  reset()
  try {
    render(plan(read()))
  } catch (error) {
    byId('notice').textContent = error.message
    byId('notice').hidden = false
  }
})
byId('demo').onclick = () => {
  for (const [key, value] of Object.entries(demo)) byId(key).value = value
  reset()
}
byId('clear').onclick = () => {
  byId('names').value = ''
  reset()
  byId('names').focus()
}
byId('numbered').onclick = () => {
  const size = roster(byId('names').value).length
  byId('players').value = size >= 4 && size <= 24 ? size : 6
  byId('auto').showModal()
  byId('players').select()
}
byId('cancel').onclick = () => byId('auto').close()
byId('auto').querySelector('form').onsubmit = event => {
  event.preventDefault()
  const length = byId('players').valueAsNumber
  byId('names').value = Array.from({length}, (_, i) => '球友' + String(i + 1).padStart(2, '0')).join(' ')
  byId('auto').close()
  reset()
}
byId('privacy').onclick = () => byId('about').showModal()
byId('about').querySelector('button').onclick = () => byId('about').close()
for (const button of document.querySelectorAll('.views button')) {
  button.onclick = () => view(button.getAttribute('aria-controls'))
}
if (location.protocol === 'file:') {
  for (const link of document.querySelectorAll('a[href^="./#"]')) link.href = './index.html' + link.hash
}
reset()

