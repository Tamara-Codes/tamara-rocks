const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseFeed } = require('../scripts/sync-stories.cjs');

const item = body => `<item><title><![CDATA[Fog &amp; me]]></title>
<link>https://medium.com/@me/fog-and-me-0f3af9c64dc2?source=rss</link>
<pubDate>Sat, 19 Dec 2026 12:33:17 GMT</pubDate>
<content:encoded><![CDATA[${body}]]></content:encoded></item>`;

test('reads a story', () => {
  const [story] = parseFeed(item('<p>I&#x2019;m first. Second.</p>'));
  assert.deepEqual(story, {
    images: [], image: '', slug: 'fog-and-me', title: 'Fog & me', date: '2026-12-19', minutes: 1,
    excerpt: 'I’m first.', content: '<p>I’m first. Second.</p>',
  });
});

test('keeps only safe markup and no remote images', () => {
  const [story] = parseFeed(item('<figure><img src="x"></figure><p onclick="x()">Hi <a href="javascript:x()">there</a></p>'
    + '<script>x()</script><img src="https://medium.com/_/stat">'));
  assert.equal(story.content, '<p>Hi <a>there</a></p>');
});

test('serves Medium pictures from the site', () => {
  const [story] = parseFeed(item('<figure><img alt="" src="https://cdn-images-1.medium.com/max/1024/1*ab_C-d.png" /><figcaption>Me &amp; fog</figcaption></figure><p>Text.</p>'));
  assert.equal(story.image, '/images/stories/1-ab_C-d.webp');
  assert.match(story.content, /^<figure><img src="\/images\/stories\/1-ab_C-d\.webp" alt="" loading="lazy"><figcaption>Me &amp; fog<\/figcaption><\/figure>/);
  assert.equal(story.content.includes('medium.com'), false);
});

test('nothing in stories/ can take over the /stories page', () => {
  const files = require('node:fs').readdirSync(require('node:path').join(__dirname, '..', 'stories'));
  assert.deepEqual(files.filter(file => /^index\./i.test(file)), []);
});
