#!/usr/bin/env node
'use strict';
// 把共用介面（tools/ui/ui.css、tools/ui/ui.js、分科列、頁首回首頁連結、分頁標題／圖示）同步到 9 個 calc-*.html，
// 並更新 index.html 的全站搜尋資料。每頁仍是完整的離線單檔。
//
//   node tools/build-ui.js          寫入
//   node tools/build-ui.js --check  只檢查是否同步（不同步時 exit 1）
//
// 本機產生器重新產生 calc-*.html 之後，跑一次這個指令即可補回介面。
// 只動標記區塊（<!-- ui:... --> 到 <!-- /ui:... -->）與 <title>；卡片、計算引擎與臨床文字一律不碰。

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const UI = path.join(__dirname, 'ui');

// 順序與名稱同入口頁
const PAGES = [
  { file: 'calc-ten.html', name: '核心十項', cw: 888 }, // 不同模板：main 920px − 左右 padding 16px
  { file: 'calc-trauma.html', name: '外傷' },
  { file: 'calc-cardio.html', name: '心血管' },
  { file: 'calc-neuro.html', name: '神經' },
  { file: 'calc-peds.html', name: '兒科' },
  { file: 'calc-triage.html', name: '檢傷與流程' },
  { file: 'calc-resp.html', name: '呼吸／感染' },
  { file: 'calc-tox.html', name: '中毒／精神' },
  { file: 'calc-gi.html', name: '腸胃／其他' },
];

const NOTE = '由 tools/build-ui.js 產生，請勿手改';
const SITE = '急診臨床小工具';
// 全站一致的分頁圖示：深藍圓角方塊＋淺藍「算」（data URI，備援網址也不會 404）
const FAVICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%2316395b'/%3E%3Ctext x='16' y='22' font-size='18' font-weight='700' text-anchor='middle' fill='%2338bdf8' font-family='sans-serif'%3E%E7%AE%97%3C/text%3E%3C/svg%3E";

function block(tag, body) {
  return `<!-- ui:${tag}：${NOTE} -->\n${body}\n<!-- /ui:${tag} -->`;
}
function blockRe(tag) {
  return new RegExp(`<!-- ui:${tag}[\\s\\S]*?<!-- /ui:${tag} -->`);
}

function navHtml(current) {
  const links = PAGES.map(p => `<a href="${p.file}"${p.file === current ? ' aria-current="page"' : ''}>${p.name}</a>`).join('');
  return `<nav class="ui-nav" aria-label="切換分科"><a class="ui-home" href="index.html">計算機首頁</a>${links}</nav>`;
}

// <head>：網址列顏色、分頁圖示、頁首對齊用的內容欄寬
function headHtml(current) {
  const cw = PAGES.find(p => p.file === current).cw || 950;
  return `<meta name="theme-color" content="#16395b">\n<link rel="icon" href="${FAVICON}">\n<style>:root{--ui-cw:${cw}px}</style>`;
}

// 頁首左上的回首頁連結（全站唯一入口）。github.io 備援網址改寫在 ui.js：
// 頁首不能放 <script>，測試與頁面約定第一段 <script> 是計算引擎。
function backHtml() {
  return `<a class="back-home" id="back-home" href="../">← ${SITE}</a>`;
}

function assetsHtml() {
  const css = fs.readFileSync(path.join(UI, 'ui.css'), 'utf8').trim();
  const js = fs.readFileSync(path.join(UI, 'ui.js'), 'utf8').trim();
  if (/<\/(style|script)/i.test(css + js)) throw new Error('ui.css / ui.js 不可包含 </style> 或 </script>');
  return `<style>\n${css}\n</style>\n<script>\n${js}\n</script>`;
}

function upsert(html, tag, body, insert) {
  const re = blockRe(tag);
  const b = block(tag, body);
  if (re.test(html)) return html.replace(re, () => b);
  return insert(html, b);
}

// 頁尾日期跟入口頁同一個「網頁更新」日：只改入口頁那一行，跑一次本指令就同步到 9 頁
function pageUpdated(indexHtml) {
  const m = indexHtml.match(/網頁更新：(\d{4}-\d{2}-\d{2})/);
  if (!m) throw new Error('index.html：頁尾找不到「網頁更新：YYYY-MM-DD」');
  return m[1];
}

function renderPage(file, html, updated) {
  const name = PAGES.find(p => p.file === file).name;
  if (updated) {
    const re = /（(?:網頁更新：\d{4}-\d{2}-\d{2}｜)?資料校對：/g;
    const n = (html.match(re) || []).length;
    if (n !== 1) throw new Error(`${file}：頁尾「（資料校對：」應出現 1 次，實際 ${n} 次`);
    html = html.replace(re, () => `（網頁更新：${updated}｜資料校對：`);
  }
  if (!/<title>[^<]*<\/title>/.test(html)) throw new Error(`${file}：找不到 <title>`);
  html = html.replace(/<title>[^<]*<\/title>/, () => `<title>計算機・${name}｜${SITE}</title>`);
  // CSP 只多放行 data: 圖片，讓內嵌的分頁圖示能顯示（default-src 'none' 會擋掉 favicon）
  html = html.replace(/(<meta http-equiv="Content-Security-Policy" content=")([^"]*)"/, (m, a, csp) => {
    if (/img-src data:/.test(csp)) return m;
    return a + (/img-src 'none'/.test(csp) ? csp.replace("img-src 'none'", 'img-src data:') : csp + '; img-src data:') + '"';
  });
  html = upsert(html, 'head', headHtml(file), (h, b) => {
    const i = h.indexOf('</head>');
    if (i < 0) throw new Error(`${file}：找不到 </head>`);
    return h.slice(0, i) + b + '\n' + h.slice(i);
  });
  html = upsert(html, 'back', backHtml(), (h, b) => {
    const i = h.indexOf('<header>');
    if (i < 0) throw new Error(`${file}：找不到 <header>`);
    return h.slice(0, i + 8) + '\n' + b + '\n' + h.slice(i + 8);
  });
  html = upsert(html, 'nav', navHtml(file), (h, b) => {
    const i = h.indexOf('</header>');
    if (i < 0) throw new Error(`${file}：找不到 </header>`);
    return h.slice(0, i + 9) + '\n' + b + '\n' + h.slice(i + 9);
  });
  html = upsert(html, 'assets', assetsHtml(), (h, b) => {
    let i = h.indexOf('<!-- 臨床回饋記錄');
    if (i < 0) i = h.lastIndexOf('</body>');
    if (i < 0) throw new Error(`${file}：找不到插入點`);
    return h.slice(0, i) + b + '\n' + h.slice(i);
  });
  return html;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e] ?? m;
  });
}
const strip = s => decode(s.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

// 從頁面讀出每張卡片的 slug 與中英文名稱（只讀，不改）
function cardsOf(html) {
  const out = [];
  const re = /<section class="card"([^>]*)>\s*<h2>([\s\S]*?)<\/h2>/g;
  let m;
  while ((m = re.exec(html))) {
    const slug = /data-slug="([^"]*)"/.exec(m[1])[1];
    const h2 = m[2];
    const zhM = /<span class="zh">([\s\S]*?)<\/span>/.exec(h2);
    const enM = /<span class="source-en">([\s\S]*?)<\/span>/.exec(h2);
    const en = strip(enM ? enM[1] : h2.split(/<br\s*\/?>/i)[0]);
    out.push({ slug, en, zh: zhM ? strip(zhM[1]) : '' });
  }
  return out;
}

// 搜尋別名：名稱裡沒有、但值班時常打的說法（只影響搜尋，不顯示）
const ALIAS = {
  'maintenance-fluids-calculations': '4-2-1 點滴',
  'simplified-pesi-pulmonary-embolism-severity-index': 'sPESI',
  'acetaminophen-overdose-nac-dosing': '普拿疼 乙醯胺酚 中毒',
  'ottawa-ankle-rule': '腳踝',
  'parkland-formula-burns': '燙傷',
  'rule-nines': '燙傷',
  'rockall-score-upper-gi-bleeding-complete': '上消化道出血 UGIB',
  'rockall-score-upper-gi-bleeding-pre-endoscopy': '上消化道出血 UGIB',
  'west-haven-criteria': '肝昏迷',
  'glasgow-blatchford-score-gbs': 'UGIB GI bleeding 胃出血 吐血 黑便',
  'alvarado-score-acute-appendicitis': '盲腸炎 appendicitis',
  'anion-gap': 'AG 代謝性酸中毒 metabolic acidosis',
  'calcium-correction-albumin': '低血鈣 高血鈣 corrected calcium',
};

function indexData(pages) {
  const rows = [];
  for (const p of PAGES) {
    for (const c of cardsOf(pages[p.file])) rows.push([p.file, c.slug, c.en, c.zh, ...(ALIAS[c.slug] ? [ALIAS[c.slug]] : [])]);
  }
  const missing = Object.keys(ALIAS).filter(s => !rows.some(r => r[1] === s));
  if (missing.length) throw new Error('搜尋別名對不到計算機：' + missing.join('、'));
  return rows;
}

function renderIndex(html, pages) {
  const json = JSON.stringify(indexData(pages)).replace(/</g, '\\u003c');
  const body = `<script type="application/json" id="ui-calcs">${json}</script>`;
  if (!blockRe('calcs').test(html)) throw new Error('index.html：缺少 <!-- ui:calcs --> 標記');
  return upsert(html, 'calcs', body);
}

function build({ check = false } = {}) {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const pages = {};
  const changed = [];
  const idxBefore = read('index.html');
  const updated = pageUpdated(idxBefore);
  for (const p of PAGES) {
    const before = read(p.file);
    const after = renderPage(p.file, before, updated);
    pages[p.file] = after;
    if (after !== before) changed.push(p.file);
  }
  const idxAfter = renderIndex(idxBefore, pages);
  if (idxAfter !== idxBefore) changed.push('index.html');
  if (!check) {
    for (const p of PAGES) fs.writeFileSync(path.join(ROOT, p.file), pages[p.file]);
    fs.writeFileSync(path.join(ROOT, 'index.html'), idxAfter);
  }
  return { changed, pages, index: idxAfter };
}

module.exports = { PAGES, build, renderPage, renderIndex, cardsOf, navHtml };

if (require.main === module) {
  const check = process.argv.includes('--check');
  const { changed } = build({ check });
  if (check) {
    if (changed.length) {
      console.error('以下檔案與 tools/ui 不同步，請執行 node tools/build-ui.js：\n  ' + changed.join('\n  '));
      process.exit(1);
    }
    console.log('全部同步');
  } else {
    console.log(changed.length ? '已更新：' + changed.join('、') : '沒有變更');
  }
}
