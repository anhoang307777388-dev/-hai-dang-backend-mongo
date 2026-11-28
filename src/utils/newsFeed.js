// Lấy tin dịch bệnh mới nhất từ báo chính thống (RSS) để lãnh đạo nắm tình hình trước khi bệnh du nhập vào Côn Đảo.
// Trang Bộ Y tế và WHO chặn lấy tin tự động, nên dùng Báo Sức khỏe & Đời sống (cơ quan ngôn luận của Bộ Y tế),
// VnExpress và Tuổi Trẻ mục Sức khỏe, rồi lọc theo từ khóa dịch bệnh.

const { stripVi } = require('./healthStats');

const FEEDS = [
  { source: 'Sức khỏe & Đời sống (Bộ Y tế)', url: 'https://suckhoedoisong.vn/rss/y-te.rss' },
  { source: 'VnExpress Sức khỏe', url: 'https://vnexpress.net/rss/suc-khoe.rss' },
  { source: 'Tuổi Trẻ Sức khỏe', url: 'https://tuoitre.vn/rss/suc-khoe.rss' },
];

// Từ khóa (không dấu) cho biết bài viết nói về dịch bệnh truyền nhiễm.
const DISEASE_WORDS = [
  'dich benh', 'o dich', 'vung dich', 'chong dich', 'phong dich', 'bung phat', 'lay lan', 'truyen nhiem', 'dich te',
  'sot xuat huyet', 'tay chan mieng', 'cum a', 'cum b', 'cum mua', 'cum gia cam', 'dich cum', 'h5n1', 'h7n9', 'covid',
  'bach hau', 'ho ga', 'thuy dau', 'mers', 'dau mua khi', 'mpox', 'thuong han', 'viem nao', 'adenovirus', 'zika',
  'chikungunya', 'ngo doc thuc pham', 'whitmore', 'liet mem cap', 'quai bi', 'lao phoi',
];
// Bỏ dấu thì các bệnh này trùng với từ thường ("sởi"/"sỏi", "dại"/"đại", "tả"/"tá"), nên so khớp giữ nguyên dấu.
const DISEASE_WORDS_ACCENTED = ['sởi', 'bệnh dại', 'chó dại', 'mèo dại', 'nghi dại', 'phòng dại', 'bệnh tả', 'dịch tả'];
// Các cụm chứa từ khóa nhưng không phải dịch bệnh, xóa trước khi so khớp.
const FALSE_FRIENDS = ['mien dich'];

const PLACE_WORDS = ['tp hcm', 'ha noi', 'ba ria', 'vung tau', 'con dao', 'mien nam', 'mien tay', 'dong nam bo'];

function decodeEntities(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
}

function parseRss(xml, source) {
  const items = [];
  const blocks = String(xml).split(/<item[\s>]/i).slice(1);
  blocks.forEach((b) => {
    const block = b.split(/<\/item>/i)[0];
    const title = decodeEntities(tag(block, 'title'));
    let link = decodeEntities(tag(block, 'link'));
    if (!link) {
      const href = block.match(/href="([^"]+)"/);
      if (href) link = href[1];
    }
    const description = decodeEntities(tag(block, 'description'));
    const pub = new Date(decodeEntities(tag(block, 'pubDate')));
    if (title && link) items.push({ title, link, summary: description.slice(0, 280), source, publishedAt: Number.isNaN(pub.getTime()) ? null : pub.toISOString() });
  });
  return items;
}

function matchAccented(text, words) {
  const t = String(text || '').normalize('NFC').toLowerCase();
  return words.filter((w) => new RegExp(`(^|[^\\p{L}])${w}($|[^\\p{L}])`, 'u').test(t));
}

function matchWords(text, words) {
  let t = ' ' + stripVi(text).replace(/[^a-z0-9]+/g, ' ') + ' ';
  FALSE_FRIENDS.forEach((w) => { t = t.split(' ' + w + ' ').join(' '); });
  return words.filter((w) => t.includes(' ' + w + ' '));
}

// Giữ bài có từ khóa dịch bệnh; bài nhắc tới TP.HCM, Bà Rịa – Vũng Tàu, Côn Đảo (gần Côn Đảo) được ưu tiên.
function filterDiseaseNews(items, { limit = 20 } = {}) {
  const seen = new Set();
  return items
    .map((it) => {
      const text = `${it.title} ${it.summary}`;
      const hits = matchWords(text, DISEASE_WORDS).concat(matchAccented(text, DISEASE_WORDS_ACCENTED));
      const near = matchWords(text, PLACE_WORDS).length > 0;
      return { ...it, keywords: hits, nearConDao: near };
    })
    .filter((it) => it.keywords.length > 0)
    .filter((it) => {
      const k = stripVi(it.title);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => (b.nearConDao - a.nearConDao) || (new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0)))
    .slice(0, limit);
}

let cache = { at: 0, data: null };
const CACHE_MS = 30 * 60 * 1000;

async function fetchDiseaseNews() {
  if (cache.data && Date.now() - cache.at < CACHE_MS) return cache.data;
  const results = await Promise.allSettled(
    FEEDS.map(async (f) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      try {
        const r = await fetch(f.url, { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (HaiDangSucKhoe)' } });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return parseRss(await r.text(), f.source);
      } finally {
        clearTimeout(timer);
      }
    })
  );
  const all = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const failed = FEEDS.filter((_, i) => results[i].status === 'rejected').map((f) => f.source);
  const data = { fetchedAt: new Date().toISOString(), items: filterDiseaseNews(all), failedSources: failed };
  if (all.length) cache = { at: Date.now(), data };
  return data;
}

module.exports = { fetchDiseaseNews, parseRss, filterDiseaseNews, FEEDS };
