'use strict';
// Товарный фид Практик HOME (тот же, что получают дилеры): точные названия, размеры,
// материалы, нагрузки и розничные цены. Сохраняется в knowledge/feed.json.
// Сервер обновляет фид сам раз в сутки; вручную: node feed.js

const fs = require('fs');
const path = require('path');

const FEED_URL = process.env.FEED_URL || 'https://praktik-home.ru/upload/nm.catalogexport/ph-catalog-moskva.xml';
const KNOWLEDGE_DIR = process.env.KNOWLEDGE_DIR || path.join(__dirname, 'knowledge');
const OUT = path.join(KNOWLEDGE_DIR, 'feed.json');
const REFRESH_MS = 24 * 3600e3;

// Поля фида, которые полезны покупателю (код → подпись).
const PROPS = [
  ['material', 'материал'],
  ['color', 'цвет'],
  ['coating_type', 'покрытие'],
  ['surfaces', 'поверхность'],
  ['thickness_metal', 'толщина металла, мм'],
  ['thickness_wall', 'толщина стенок, мм'],
  ['thickness_wire', 'толщина проволоки, мм'],
  ['max_shelf_load', 'макс. нагрузка на элемент, кг'],
  ['shel_count', 'полок'],
  ['basket_count', 'корзин'],
  ['hose_count', 'штанг'],
  ['sections_count', 'секций'],
  ['branches_count', 'отделений'],
  ['in_package_count', 'в упаковке, шт.'],
  ['edge', 'кромка, мм'],
  ['perforation_step', 'шаг перфорации, мм'],
  ['guarantee', 'гарантия'],
];

function decode(s) {
  return String(s || '')
    .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&laquo;/g, '«').replace(/&raquo;/g, '»').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');
}

function plain(html) {
  return decode(html)
    .replace(/<(br|\/p|\/li|\/h\d)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

function field(xml, tag) {
  const m = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return m ? decode(m[1]).trim() : '';
}

function parse(xml) {
  const products = [];
  const stack = []; // путь разделов
  let pendingName = false;
  const re = /<section>|<\/section>|<item>[\s\S]*?<\/item>|<name>([\s\S]*?)<\/name>/g;
  let m;
  while ((m = re.exec(xml))) {
    const t = m[0];
    if (t === '<section>') {
      stack.push('');
      pendingName = true;
    } else if (t === '</section>') {
      stack.pop();
      pendingName = false;
    } else if (t.startsWith('<name>')) {
      if (pendingName && stack.length) stack[stack.length - 1] = decode(m[1]).trim();
      pendingName = false;
    } else {
      pendingName = false;
      const item = t;
      const name = field(item, 'name');
      if (!name) continue;
      const price = Number(field(item, 'price24').replace(',', '.')) || null;
      const h = field(item, 'height'), w = field(item, 'width'), d = field(item, 'depth');
      const props = {};
      for (const [code, label] of PROPS) {
        const v = field(item, code);
        if (v) props[label] = v;
      }
      products.push({
        id: field(item, 'id'),
        name,
        price,
        // Высота × ширина × глубина, как на сайте.
        dims: h && w && d ? `${h}x${w}x${d} мм` : '',
        weight: field(item, 'weigth') ? field(item, 'weigth') + ' кг' : '',
        category: stack.filter(Boolean).join(' / '),
        desc: plain(field(item, 'preview_text') || field(item, 'detail_text')).slice(0, 400),
        props,
      });
    }
  }
  return products;
}

async function refresh() {
  const res = await fetch(FEED_URL, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; site-chat-feed/1.0)' }, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const products = parse(await res.text());
  if (products.length < 10) throw new Error(`в фиде всего ${products.length} товаров, файл не обновлён`);
  fs.mkdirSync(KNOWLEDGE_DIR, { recursive: true });
  const tmp = OUT + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ updated: new Date().toISOString(), source: FEED_URL, products }, null, 1));
  fs.renameSync(tmp, OUT);
  return products.length;
}

// Для сервера: обновить сразу, если файл старше суток, и дальше раз в сутки.
function startAutoRefresh() {
  const run = () =>
    refresh()
      .then((n) => console.log(`Фид: ${n} товаров`))
      .catch((e) => console.error('Фид не обновлён:', e.message));
  let age = Infinity;
  try {
    age = Date.now() - fs.statSync(OUT).mtimeMs;
  } catch {}
  if (age > REFRESH_MS) run();
  setInterval(run, REFRESH_MS).unref();
}

module.exports = { parse, refresh, startAutoRefresh };

if (require.main === module) {
  refresh()
    .then((n) => console.log(`Готово: ${n} товаров → knowledge/feed.json`))
    .catch((e) => {
      console.error('Ошибка:', e.message);
      process.exit(1);
    });
}
