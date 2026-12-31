// Writes the tool list and the affiliate disclosure into tools.html from data/tools.ts.
//   node scripts/build-tools.cjs           update tools.html
//   node scripts/build-tools.cjs --check   fail if tools.html is out of date
const fs = require('node:fs');
const path = require('node:path');
const { categories, tools } = require('../data/tools.ts');

const file = path.resolve(__dirname, '..', 'tools.html');
const check = process.argv.includes('--check');
const esc = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Node strips the types without checking them, so check what would break the page.
for (const tool of tools) {
    const fail = (why) => { throw new Error(`data/tools.ts, ${tool.name}: ${why}`); };
    if (!categories.some((c) => c.id === tool.category)) fail(`unknown category "${tool.category}"`);
    for (const key of ['name', 'logo', 'description', 'url']) if (!tool[key]) fail(`"${key}" is empty`);
    for (const key of ['url', 'affiliateUrl', 'referralUrl']) {
        if (tool[key] !== undefined && !/^https:\/\/\S+$/.test(tool[key])) fail(`"${key}" must be an https:// address`);
    }
}

function card(tool) {
    const affiliate = Boolean(tool.affiliateUrl);
    const referral = Boolean(tool.referralUrl);
    const lines = [
        `<li class="tool">`,
        `    <img class="tool-logo" src="${esc(tool.logo)}" alt="" width="28" height="28" loading="lazy">`,
        `    <div>`,
        `        <h3><a href="${esc(tool.affiliateUrl || tool.referralUrl || tool.url)}" target="_blank" rel="${affiliate || referral ? 'sponsored ' : ''}noopener" translate="no">${esc(tool.name)} <span aria-hidden="true">↗</span></a></h3>`,
        `        <p>${esc(tool.description)}</p>`,
    ];
    if (affiliate) lines.push(`        <p class="tool-note">Affiliate link</p>`);
    else if (referral) lines.push(`        <p class="tool-note">Referral link</p>`);
    if (tool.discount) {
        lines.push(`        <p class="tool-note"><span>Discount code</span> <code translate="no">${esc(tool.discount.code)}</code></p>`);
        if (tool.discount.note) lines.push(`        <p class="tool-note">${esc(tool.discount.note)}</p>`);
    }
    lines.push(`    </div>`, `</li>`);
    return lines;
}

const list = categories.flatMap((category) => {
    const items = tools.filter((tool) => tool.category === category.id);
    if (!items.length) return [];
    return [
        `<section class="tool-group" aria-labelledby="tools-${category.id}">`,
        `    <h2 id="tools-${category.id}">${esc(category.title)}</h2>`,
        `    <ul class="tool-list">`,
        ...items.flatMap(card).map((line) => '        ' + line),
        `    </ul>`,
        `</section>`,
    ];
});

// Shown once at least one tool has an affiliate or referral link.
const disclosure = tools.some((tool) => tool.affiliateUrl || tool.referralUrl)
    ? ['<p class="tools-disclosure"><strong>Affiliate disclosure:</strong> <span>links marked “Affiliate link” or “Referral link” may earn me a commission or account credit at no extra cost to you.</span></p>']
    : [];

function fill(html, name, lines) {
    const pattern = new RegExp(`([ \\t]*)<!-- ${name}:start -->[\\s\\S]*?<!-- ${name}:end -->`);
    if (!pattern.test(html)) throw new Error(`tools.html is missing the ${name} markers`);
    return html.replace(pattern, (all, indent) =>
        [`<!-- ${name}:start -->`, ...lines, `<!-- ${name}:end -->`].map((line) => indent + line).join('\n'));
}

const source = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const result = fill(fill(source, 'disclosure', disclosure), 'tools', list);

const unconfirmed = tools.filter((tool) => tool.confirmed === false).map((tool) => tool.name);
if (unconfirmed.length) console.warn(`Note: descriptions still to confirm in data/tools.ts: ${unconfirmed.join(', ')}.`);

if (check) {
    if (result !== source) { console.error('Out of date: tools.html'); process.exitCode = 1; }
    else console.log('tools.html matches data/tools.ts.');
} else {
    if (result !== source) fs.writeFileSync(file, result);
    console.log(`Built tools.html with ${tools.length} tools.`);
}
