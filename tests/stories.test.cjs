const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.join(__dirname, '..');

test('every listed story has its page and picture', () => {
  for (const story of require('../scripts/stories-data.json')) {
    assert.ok(fs.existsSync(path.join(root, 'stories', `${story.slug}.html`)), story.slug);
    if (story.image) assert.ok(fs.existsSync(path.join(root, story.image)), story.image);
  }
});

test('nothing in stories/ can take over the /stories page', () => {
  const files = fs.readdirSync(path.join(root, 'stories'));
  assert.deepEqual(files.filter(file => /^index\./i.test(file)), []);
});
