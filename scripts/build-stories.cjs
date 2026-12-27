// Builds story pages and the lists of them: stories.html, the home page and the sitemap.
// write([story]) adds or replaces a story; stories-data.json lists every one.
const fs = require('node:fs');
const path = require('node:path');
const { header, footer } = require('../shared-nav.js');
const { newsletter } = require('./signup-markup.cjs');

const root = path.resolve(__dirname, '..');
const SITE = 'https://www.tamara.rocks';

const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const longDate = date => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB',
  { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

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
    <link rel="stylesheet" href="/signup.css">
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
    ${newsletter(`article:${story.slug}`)}
    </main>

    ${footer()}

    <script defer src="/signup.js"></script>
    <script defer src="/site-events.js"></script>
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

  for (const { content, ...story } of stories) {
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

module.exports = { write };
