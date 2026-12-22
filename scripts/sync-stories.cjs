// Copies stories from Medium onto the site: `npm run stories`.
// Each gets its own page in stories/, listed on stories.html and in the sitemap.
// Medium's feed only holds the latest ten, so older pages are kept as they are.
const fs = require('node:fs');
const path = require('node:path');
const { header, footer } = require('../shared-nav.js');

const root = path.resolve(__dirname, '..');
const FEED_URL = 'https://medium.com/feed/@codewithtamara';
const SITE = 'https://www.tamara.rocks';
// Pictures are saved here, so readers' browsers never contact Medium.
const IMAGE_DIR = 'images/stories';
// Medium serves a smaller WebP of each upload from this address.
const IMAGE_URL = 'https://cdn-images-1.medium.com/v2/resize:fit:1400/format:webp/';
// Only these survive, without their attributes.
const ALLOWED = new Set(['p', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'strong', 'em', 'a', 'br', 'hr', 'pre', 'code']);

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = text => text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, code) => {
  if (code[0] !== '#') return entities[code.toLowerCase()] ?? match;
  const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
  return point <= 0x10ffff ? String.fromCodePoint(point) : match;
});
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = html => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const longDate = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB',
  { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
// ".../@me/maybe-i-should-sell-fog-0f3af9c64dc2" -> "maybe-i-should-sell-fog"
const slugOf = url => url.split('?')[0].split('/').pop().replace(/-[0-9a-f]{8,}$/, '');

function field(item, name) {
  const match = item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return match ? match[1].replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '').trim() : '';
}

// A Medium picture becomes a local one. Anything else in a figure is dropped.
function figure(html, images) {
  const id = html.match(/<img[^>]+src="https:\/\/cdn-images-1\.medium\.com\/max\/\d+\/(\d\*[\w-]+(?:\.\w+)?)"/)?.[1];
  if (!id) return '';
  const file = `${IMAGE_DIR}/${id.replace(/\.\w+$/, '').replace('*', '-')}.webp`;
  images.push({ file, url: IMAGE_URL + id });
  const alt = decode(html.match(/<img[^>]+alt="([^"]*)"/)?.[1] || '');
  const caption = plain(html.match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/)?.[1] || '');
  return `<figure><img src="/${file}" alt="${escape(alt)}" loading="lazy">${caption ? `<figcaption>${escape(caption)}</figcaption>` : ''}</figure>\n`;
}

function clean(html, images) {
  const body = html.replace(/<(script|style|iframe)\b[\s\S]*?<\/\1>/gi, '');
  // Figures are rebuilt separately; the capture group puts them at odd positions.
  return body.split(/(<figure\b[\s\S]*?<\/figure>)/i)
    .map((part, index) => (index % 2 ? figure(part, images) : cleanText(part))).join('');
}

function cleanText(body) {
  return body.split(/(<[^>]*>)/).map((part, index) => {
    if (index % 2 === 0) return escape(decode(part));
    const [, closing, name] = part.match(/^<(\/?)([a-z0-9]+)/i) || [];
    const tag = name?.toLowerCase();
    if (!ALLOWED.has(tag)) return '';
    if (tag !== 'a' || closing) return `<${closing}${tag}>`;
    const href = decode(part.match(/\shref="([^"]*)"/i)?.[1] || '');
    return /^https?:\/\//i.test(href) ? `<a href="${escape(href)}" rel="noopener">` : '<a>';
  }).join('').replace(/<(p|h3|h4)>\s*<\/\1>/g, '')
    // Medium adds this to stories imported from this site.
    .replace(/<p>(<em>)?Originally published at (?:(?!<\/p>)[\s\S])*?tamara\.rocks(?:(?!<\/p>)[\s\S])*<\/p>/g, '').replace(/(<\/(p|h3|h4|ul|ol|blockquote|pre)>)(?=<)/g, '$1\n');
}

// The subtitle, or the opening sentence when there is none.
function excerptOf(content) {
  const first = (content.match(/<(p|h3|h4|blockquote)>[\s\S]*?<\/\1>/g) || []).map(plain).find(Boolean) || '';
  const sentence = first.match(/^.*?[.!?](?=\s|$)/)?.[0] || first;
  return sentence.length > 200 ? `${sentence.slice(0, 200).replace(/\s+\S*$/, '')}…` : sentence;
}

function parseFeed(xml) {
  return (xml.match(/<item>[\s\S]*?<\/item>/g) || []).map(item => {
    const images = [];
    const content = clean(field(item, 'content:encoded'), images);
    const date = new Date(field(item, 'pubDate'));
    return {
      images,
      image: images[0] ? `/${images[0].file}` : '',
      slug: slugOf(field(item, 'link')),
      title: decode(field(item, 'title')),
      date: Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10),
      minutes: Math.max(1, Math.round(plain(content.replace(/<figure>[\s\S]*?<\/figure>/g, '')).split(' ').length / 265)),
      excerpt: excerptOf(content),
      content,
    };
  }).filter(story => /^[a-z0-9-]+$/.test(story.slug) && story.title && story.date && story.content);
}

const meta = story => `<p class="story-meta"><time datetime="${story.date}">${longDate(story.date)}</time> · ${story.minutes} min read</p>`;

function storyPage(story) {
  const url = `${SITE}/stories/${story.slug}`;
  const title = escape(story.title);
  const description = escape(story.excerpt);
  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title} | Tamara</title>
    <meta name="description" content="${description}">
    <link rel="canonical" href="${url}">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:url" content="${url}">
    <meta property="og:type" content="article">
    <meta name="twitter:card" content="${story.image ? 'summary_large_image' : 'summary'}">${story.image ? `
    <meta property="og:image" content="${SITE}${story.image}">` : ''}
    <meta name="twitter:creator" content="@codewithtamara">
    <link rel="stylesheet" href="/styles.css">
    <link rel="stylesheet" href="/stories.css">
    <link rel="stylesheet" href="/site-shell.css">
    <script defer src="/shared-nav.js"></script>
    <script defer src="/visitor-counter.js"></script>
</head>
<body>

    <a href="#main-content" class="skip-link">Skip to content</a>

    ${header('stories')}

    <main id="main-content" class="stories">
        <article>
            <a class="stories-back" href="/stories">← All stories</a>
            <h1 class="story-heading">${title}</h1>
            ${meta(story)}
            <div class="story-body">
${story.content.trim()}
            </div>
            <a class="stories-back" href="/stories">← All stories</a>
        </article>
    </main>

    ${footer()}

    <script defer src="/_vercel/insights/script.js"></script>
    <script defer src="/_vercel/speed-insights/script.js"></script>
</body>
</html>
`;
}

const listItem = story => `            <li>
                <a class="story-link" href="/stories/${story.slug}">
                    <h2 class="story-title">${escape(story.title)}</h2>
                    <div class="story-card${story.image ? ' has-cover' : ''}">${story.image ? `
                        <img class="story-cover" src="${story.image}" alt="" loading="lazy">` : ''}
                        <p class="story-card-title" aria-hidden="true">${escape(story.title)}</p>
                        <p class="story-excerpt">${escape(story.excerpt)}</p>
                        ${meta(story)}
                    </div>
                </a>
            </li>`;

// The home page shows the picture straight away, and the subtitle on hover.
const homeCard = story => `            <li>
                <a class="home-card" href="/stories/${story.slug}">
                    <div class="home-card-picture">${story.image ? `
                        <img src="${story.image}" alt="" loading="lazy">` : ''}
                        <p>${escape(story.excerpt)}</p>
                    </div>
                    <h3>${escape(story.title)}</h3>
                    ${meta(story)}
                </a>
            </li>`;

// Replaces what sits between two marker comments, keeping the file's line endings.
function fill(file, name, content) {
  const filename = path.join(root, file);
  const text = fs.readFileSync(filename, 'utf8');
  const marker = new RegExp(`(<!-- ${name}:start -->)[\\s\\S]*?([ \\t]*<!-- ${name}:end -->)`);
  if (!marker.test(text)) throw new Error(`${file} has no ${name} markers`);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(filename, text.replace(marker, (match, start, end) => `${start}${eol}${content.replace(/\r?\n/g, eol)}${eol}${end}`));
}

function write(stories) {
  const folder = path.join(root, 'stories');
  // Not inside stories/: Vercel would serve an index file there as the /stories page itself.
  const indexFile = path.join(root, 'scripts', 'stories-data.json');
  fs.mkdirSync(folder, { recursive: true });
  const known = new Map((fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : [])
    .map(story => [story.slug, story]));

  for (const { content, images, ...story } of stories) {
    known.set(story.slug, story);
    fs.writeFileSync(path.join(folder, `${story.slug}.html`), storyPage({ ...story, content }));
  }

  const all = [...known.values()].sort((a, b) => b.date.localeCompare(a.date));
  fs.writeFileSync(indexFile, `${JSON.stringify(all, null, 2)}\n`);
  fill('stories.html', 'stories', all.map(listItem).join('\n'));
  fill('index.html', 'latest', all.slice(0, 3).map(homeCard).join('\n'));
  fill('sitemap.xml', 'stories', all.map(story => `  <url>
    <loc>${SITE}/stories/${story.slug}</loc>
    <lastmod>${story.date}</lastmod>
  </url>`).join('\n'));
  return all.length;
}

async function download({ file, url }) {
  const filename = path.join(root, file);
  if (fs.existsSync(filename)) return;
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/webp')) {
    throw new Error(`Could not download ${url} (${response.status})`);
  }
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  fs.writeFileSync(filename, Buffer.from(await response.arrayBuffer()));
}

async function sync(source) {
  let xml;
  if (source) {
    xml = fs.readFileSync(source, 'utf8');
  } else {
    const response = await fetch(FEED_URL, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`Medium returned ${response.status}`);
    xml = await response.text();
  }
  const stories = parseFeed(xml);
  if (!stories.length) throw new Error('No stories found, nothing changed');
  // Before any page is written, so no page points at a missing picture.
  for (const image of stories.flatMap(story => story.images)) await download(image);
  console.log(`Updated ${stories.length} stories, ${write(stories)} on the site.`);
}

module.exports = { parseFeed };
if (require.main === module) {
  sync(process.argv[2]).catch(error => { console.error(error.message); process.exitCode = 1; });
}
