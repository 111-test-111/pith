import { readFile } from 'node:fs/promises'

const series = '<pith-series label="Self-serve" field="direct"></pith-series><pith-series label="Assisted" field="assisted"></pith-series>'

export const visualizationSkillFiles = ['SKILL.md', 'references/charts.md', 'references/advanced-charts.md',
  'references/diagrams.md', 'references/diagnostics.md', 'references/maps.md', 'references/examples.md',
  'references/office-templates.md', 'references/development-templates.md', 'references/math-templates.md',
  'references/writing-templates.md', 'references/function-plots.md', 'references/geometry.md']

export async function readConvolutionExample() {
  const path = new URL('../../resources/skills/pith-visualize/references/diagrams.md', import.meta.url)
  const markdown = await readFile(path, 'utf8')
  const html = markdown.match(/\x60\x60\x60html\n([\s\S]+?)\n\x60\x60\x60/)?.[1]
  if (!html) throw new Error('The diagram skill needs its complete convolution example.')
  return html
}

async function readTemplate(file, heading) {
  const path = new URL(`../../resources/skills/pith-visualize/references/${file}`, import.meta.url)
  const markdown = await readFile(path, 'utf8')
  const section = heading ? markdown.split(`\n## ${heading}\n`)[1]?.split('\n## ')[0] : markdown
  const input = section?.match(/\x60\x60\x60json\n([\s\S]+?)\n\x60\x60\x60/)?.[1]
  if (!input) throw new Error(`Missing visualization template in ${file}${heading ? `: ${heading}` : ''}.`)
  return JSON.parse(input)
}

export function readMathTemplate() {
  return readTemplate('math-templates.md', 'Reveal a derivation in steps')
}

export function readNextVisualizationTemplates() {
  return Promise.all([
    readTemplate('function-plots.md'), readTemplate('geometry.md'),
    readTemplate('office-templates.md', 'Budget variance waterfall'),
    readTemplate('development-templates.md', 'Release risk matrix'),
    readTemplate('office-templates.md', 'Option decision table')
  ])
}

export const libraryCharts = {
  column: '<pith-chart kind="column" label="Channel volume" data-ref="channels" category="channel" mode="stacked" unit="orders">' + series + '</pith-chart>',
  donut: '<pith-chart kind="donut" label="Order mix" data-ref="channels" category="channel" value="direct"></pith-chart>',
  bar: '<pith-chart kind="bar" label="Channel comparison" data-ref="channels" category="channel">' + series + '</pith-chart>',
  line: '<pith-chart kind="line" label="Weekly trend" data-ref="channels" category="week">' + series + '</pith-chart>',
  area: '<pith-chart kind="area" label="Weekly volume" data-ref="channels" category="week" mode="stacked">' + series + '</pith-chart>',
  pie: '<pith-chart kind="pie" label="Assisted orders" data-ref="channels" category="channel" value="assisted"></pith-chart>',
  scatter: '<pith-chart kind="scatter" label="Conversions" data-ref="channels" category="channel" value="direct" x="visits" x-label="Visits" y-label="Orders"></pith-chart>',
  bubble: '<pith-chart kind="bubble" label="Conversions and returns" data-ref="channels" category="channel" value="direct" x="visits" size="returns" size-label="Returns"></pith-chart>',
  histogram: '<pith-chart kind="histogram" label="Wait distribution" data-ref="waits" value="wait"></pith-chart>',
  heatmap: '<pith-chart kind="heatmap" label="Weekend volume" data-ref="schedule" category="shift" y-category="day" value="volume"></pith-chart>',
  radar: '<pith-chart kind="radar" label="Order profiles" data-ref="channels" category="profile">' + series + '</pith-chart>',
  funnel: '<pith-chart kind="funnel" label="Conversion stages" data-ref="stages" category="stage" value="value" unit="people"></pith-chart>',
  waterfall: '<pith-chart kind="waterfall" label="Budget changes" data-ref="changes" category="stage" value="value"></pith-chart>',
  'box-plot': '<pith-box-plot label="Wait times by queue（s）" data-ref="waits" category="group" value="wait" unit="s"></pith-box-plot>',
  sparkline: '<pith-sparkline label="Weekly self-serve orders" data-ref="channels" category="week" value="direct"></pith-sparkline>',
  ranking: '<pith-ranking label="Stages by volume" data-ref="stages" category="stage" value="value" unit="customers"></pith-ranking>',
  sankey: `<pith-sankey label="Ordering paths" data-ref="routes" value="volume" unit="orders">
    <pith-stage label="Entry" field="entry"></pith-stage><pith-stage label="Help" field="help"></pith-stage>
    <pith-stage label="Outcome" field="outcome"></pith-stage>
  </pith-sankey>`
}

export const libraryDiagram = `<pith-diagram label="Quantities combine into an output" width="520" height="120">
  <pith-matrix id="samples" rows="2" columns="2" x="12" y="12" width="96" height="96" label="Samples" tone="blue">
    <pith-cell row="1" column="1" label="A"></pith-cell>
    <pith-cell row="1" column="2" label="B"></pith-cell>
    <pith-cell row="2" column="1" label="C"></pith-cell>
    <pith-cell row="2" column="2" label="D"></pith-cell>
  </pith-matrix>
  <pith-node id="sum" x="228" y="32" width="56" height="56" label="+" shape="operator"></pith-node>
  <pith-node id="result" x="392" y="32" width="116" height="56" label="Total" value-ref="total" tone="accent" shape="pill"></pith-node>
  <pith-edge from="samples" to="sum" kind="line"></pith-edge>
  <pith-edge from="sum" to="result" kind="arrow"></pith-edge>
</pith-diagram>`

export const convolutionChain = `<pith-diagram label="卷积与全局平均池化" width="636" height="174" min-width="600">
  <pith-matrix id="chain-input" label="7×7 输入" x="8" y="8" width="126" height="126" rows="7" columns="7" tone="blue">
    <pith-cell row="3" column="3" tone="cyan"></pith-cell><pith-cell row="3" column="4" tone="cyan"></pith-cell><pith-cell row="3" column="5" tone="cyan"></pith-cell>
    <pith-cell row="4" column="3" tone="cyan"></pith-cell><pith-cell row="4" column="4" tone="cyan"></pith-cell><pith-cell row="4" column="5" tone="cyan"></pith-cell>
    <pith-cell row="5" column="3" tone="cyan"></pith-cell><pith-cell row="5" column="4" tone="cyan"></pith-cell><pith-cell row="5" column="5" tone="cyan"></pith-cell>
  </pith-matrix>
  <pith-matrix id="chain-first" label="5×5 特征" x="218" y="21" width="100" height="100" rows="5" columns="5" tone="green"></pith-matrix>
  <pith-matrix id="chain-second" label="3×3 特征" x="409" y="38" width="66" height="66" rows="3" columns="3" tone="amber"></pith-matrix>
  <pith-node id="chain-output" label="结果" x="566" y="47" width="62" height="48" tone="violet"></pith-node>
  <pith-node id="chain-caption-input" label="7×7 输入" x="8" y="144" width="126" height="22" shape="text"></pith-node>
  <pith-node id="chain-caption-first" label="5×5 特征" x="218" y="144" width="100" height="22" shape="text"></pith-node>
  <pith-node id="chain-caption-second" label="3×3 特征" x="402" y="144" width="80" height="22" shape="text"></pith-node>
  <pith-node id="chain-caption-output" label="一个输出值" x="560" y="144" width="74" height="22" shape="text"></pith-node>
  <pith-edge from="chain-input" to="chain-first" from-port="right" to-port="left" label="3×3 卷积核"></pith-edge>
  <pith-edge from="chain-first" to="chain-second" from-port="right" to-port="left" label="3×3 卷积核"></pith-edge>
  <pith-edge from="chain-second" to="chain-output" from-port="right" to-port="left" label="全局平均池化"></pith-edge>
</pith-diagram>`

export const libraryCalendar = '<pith-calendar label="Daily jobs" data-ref="activity" date="day" value="count" unit="jobs" weeks="2"></pith-calendar>'
export const libraryMap = '<pith-map label="Service locations" data-ref="sites" place="city" latitude="latitude" longitude="longitude" value="requests" unit="requests"></pith-map>'
export const librarySteps = `<pith-steps label="From samples to a sum" bind="phase">
  <pith-step label="Read the matrix" value="locate"><p>Identify the four matrix samples.</p></pith-step>
  <pith-step label="Combine the samples" value="combine"><p>Add the four selected samples.</p><pith-number label="Total" value-ref="total"></pith-number></pith-step>
</pith-steps>`

export const libraryDiagnostics = {
  timing: `<pith-timing label="Request timeline" total="100">
    <pith-span id="network" label="Network" start="0" duration="10" group="Request"></pith-span>
    <pith-span id="cache" label="Cache read" start="5" duration="5" group="Storage" tone="green"></pith-span>
    <pith-span id="render" label="Render" start="96" duration="3" group="Request"></pith-span>
  </pith-timing>`,
  'flame-chart': `<pith-flame-chart label="Render profile">
    <pith-span id="root" label="Render" start="0" duration="10" tone="blue"></pith-span>
    <pith-span id="parse" label="Parse" start="1" duration="3" parent="root"></pith-span>
    <pith-span id="layout" label="Layout" start="4" duration="5" parent="root"></pith-span>
  </pith-flame-chart>`,
  'stack-trace': `<pith-stack-trace label="Queue failure" name="Error" message="Worker unavailable">
    <pith-frame label="startJob" file="src/worker.ts" line="42" column="9" kind="app">
      <pith-source-line line="41" text="const worker = pool.next()"></pith-source-line>
      <pith-source-line line="42" text="throw new Error('Worker unavailable')"></pith-source-line>
    </pith-frame>
    <pith-frame label="processQueue" file="src/queue.ts" line="12" column="5" kind="app"></pith-frame>
  </pith-stack-trace>`
}

const charts = Object.values(libraryCharts)
const rows = Array.from({ length: Math.ceil(charts.length / 2) }, (_, index) =>
  `<pith-row>${charts.slice(index * 2, index * 2 + 2).join('')}</pith-row>`)

export const libraryView = {
  version: 1, title: 'Built-in visualization gallery', summary: 'The component library includes diagram primitives and common charts.',
  html: `<pith-stack>${libraryDiagram}${rows.join('')}${libraryCalendar}${libraryMap}${Object.values(libraryDiagnostics).join('')}${librarySteps}</pith-stack>`,
  state: { total: 16, phase: 'locate' },
  data: {
    channels: [
      { channel: 'Web', profile: '用户首次体验调查分类（网页注册渠道）', week: 'Week 1', direct: 16, assisted: 8, visits: 30, returns: 3 },
      { channel: 'Chat', profile: '用户首次体验调查分类（即时聊天渠道）', week: 'Week 2', direct: 9, assisted: 15, visits: 22, returns: 4 },
      { channel: 'Phone', profile: '用户首次体验调查分类（电话客服渠道）', week: 'Week 3', direct: 2, assisted: 10, visits: 8, returns: 1 }
    ],
    waits: [
      ...[4, 5, 6, 6, 7, 7, 9, 13, 21].map(wait => ({ group: 'Interactive', wait })),
      ...[3, 4, 4, 5, 6, 6].map(wait => ({ group: 'Background', wait }))
    ],
    schedule: [
      { day: 'Saturday', shift: 'Morning', volume: 9 }, { day: 'Saturday', shift: 'Afternoon', volume: 5 },
      { day: 'Sunday', shift: 'Morning', volume: 6 }, { day: 'Sunday', shift: 'Afternoon', volume: 12 }
    ],
    stages: [
      { stage: 'Visited', value: 160 }, { stage: 'Started', value: 103 }, { stage: 'Reviewed', value: 85 },
      { stage: 'Confirmed', value: 52 }, { stage: 'Ordered', value: 48 }, { stage: 'Fulfilled', value: 43 },
      { stage: 'Retained', value: 39 }
    ],
    changes: [{ stage: 'Reserve', value: 10 }, { stage: 'Labor', value: -14 }, { stage: 'Recovery', value: 7 }],
    activity: [{ day: '2026-01-05', count: 1 }, { day: '2026-01-07', count: 6 }, { day: '2026-01-13', count: 4 }],
    routes: [
      { entry: 'Web', help: '验证并完成帐户信息设置', outcome: '订阅确认并发出欢迎邮件', volume: 12 },
      { entry: 'Web', help: 'Assisted', outcome: 'Reviewed', volume: 6 },
      { entry: 'Chat', help: 'Assisted', outcome: '订阅确认并发出欢迎邮件', volume: 10 }
    ],
    sites: [
      { city: 'Hong Kong', latitude: 22.32, longitude: 114.17, requests: 120 },
      { city: 'Sydney', latitude: -33.87, longitude: 151.21, requests: 98 },
      { city: 'Berlin', latitude: 52.52, longitude: 13.41, requests: 90 }
    ]
  }
}

const weeklySeries = '<pith-series label="搜索" field="search"></pith-series><pith-series label="推荐" field="referral"></pith-series><pith-series label="社交" field="social"></pith-series>'
const weeklyPaid = (label, axis = '') => `<pith-chart label="${label}" kind="line" data-ref="weeklyPaid" category="week" unit="人"${axis}>${weeklySeries}</pith-chart>`

export const labelLayoutGallery = {
  data: {
    weeklyPaid: [22, 28, 31, 35, 34, 40, 47, 54].map((search, index) => ({
      week: `W${index + 1}`, search, referral: [38, 42, 49, 52, 58, 61, 74, 79][index],
      social: [8, 10, 11, 13, 12, 14, 16, 16][index]
    })),
    engagement: [
      [18, 24, 21, 33, 52, 44], [20, 27, 25, 39, 61, 55], [19, 26, 24, 36, 57, 49],
      [21, 29, 27, 41, 64, 58], [16, 22, 20, 30, 47, 38]
    ].flatMap((day, index) => day.map((value, hour) => ({
      day: `周${'一二三四五'[index]}`, hour: ['08:00', '11:00', '14:00', '17:00', '20:00', '22:00'][hour], value
    })))
  },
  html: `${weeklyPaid('每周付费人数')}
    ${weeklyPaid('按来源对照付费人数 (人)', ' y-label="人"')}
    ${weeklyPaid('按周比较来源（人）', ' y-label="付费人数（人）"')}
    <pith-chart label="互动指数（0–100）" kind="heatmap" data-ref="engagement" category="hour" y-category="day"
      value="value" x-label="时段" y-label="星期"></pith-chart>
    <pith-timing label="POST /orders 的耗时分布" unit="ms" total="5250">
      <pith-span id="request" label="POST /orders" start="0" duration="5250" tone="red"></pith-span>
      <pith-span id="auth" label="鉴权" parent="request" start="6" duration="28" tone="cyan"></pith-span>
      <pith-span id="key" label="读取幂等键" parent="auth" start="34" duration="18" tone="green"></pith-span>
      <pith-span id="reserve" label="预占库存" parent="request" start="52" duration="175" tone="red"></pith-span>
      <pith-span id="charge" label="扣款 · 第 1 次" parent="request" start="227" duration="1500" tone="red"></pith-span>
      <pith-span id="retry" label="扣款 · 重试 1" parent="request" start="1775" duration="1590" tone="red"></pith-span>
      <pith-span id="retry2" label="扣款 · 重试 2" parent="request" start="3389" duration="1720" tone="red"></pith-span>
      <pith-span id="release" label="释放库存" parent="request" start="5130" duration="90" tone="red"></pith-span>
      <pith-span id="response" label="返回 504" parent="request" start="5230" duration="0" tone="red"></pith-span>
    </pith-timing>
    <pith-diagram label="下单链路的调用拓扑" width="600" height="280">
      <pith-node id="browser" label="浏览器" x="12" y="132" width="76" height="44" tone="blue"></pith-node>
      <pith-node id="gateway" label="API 网关" x="112" y="124" width="96" height="60"></pith-node>
      <pith-node id="order" label="订单服务" x="232" y="124" width="104" height="60" tone="red"></pith-node>
      <pith-node id="inventory" label="库存服务" x="412" y="12" width="116" height="44" tone="blue"></pith-node>
      <pith-node id="payment" label="支付网关" x="412" y="84" width="116" height="44" tone="red"></pith-node>
      <pith-node id="redis" label="Redis 幂等键" x="412" y="156" width="116" height="44" tone="green"></pith-node>
      <pith-node id="kafka" label="Kafka 事件" x="412" y="228" width="116" height="44" tone="violet"></pith-node>
      <pith-edge from="browser" to="gateway" from-port="right" to-port="left"></pith-edge>
      <pith-edge from="gateway" to="order" from-port="right" to-port="left"></pith-edge>
      <pith-edge from="order" to="inventory" from-port="right" to-port="left" label="预占"></pith-edge>
      <pith-edge from="order" to="payment" from-port="right" to-port="left" label="扣款" tone="red"></pith-edge>
      <pith-edge from="order" to="redis" from-port="right" to-port="left"></pith-edge>
      <pith-edge from="order" to="kafka" from-port="right" to-port="left" label="事件"></pith-edge>
    </pith-diagram>
    <pith-diagram label="紧密布局的关系说明" width="260" height="84">
      <pith-node id="request" label="发起请求" x="0" y="0" width="122" height="84"></pith-node>
      <pith-node id="result" label="返回结果" x="138" y="0" width="122" height="84"></pith-node>
      <pith-edge from="request" to="result" from-port="right" to-port="left" label="校验后转交同步状态"></pith-edge>
    </pith-diagram>`
}
