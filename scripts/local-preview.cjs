const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const port = Number(process.env.PREVIEW_PORT || 4173);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain' };
http.createServer(async (req, res) => {
  try {
    let pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (/^\/api\/workshop/.test(pathname)) { res.writeHead(410); return res.end('Service unavailable'); }
    if (/^\/(workshop|ai-demystified)/.test(pathname) || ['/unsubscribe', '/confirmed.html'].includes(pathname)) {
      res.writeHead(308, { Location: '/' }); return res.end();
    }
    if (pathname === '/api/visitor-count') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"visits":0}'); }
    if (pathname.startsWith('/_vercel/')) { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(); }
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); return res.end(); }
    if (['/about', '/blogs/blog.html'].includes(pathname)) {
      res.writeHead(308, { Location: '/stories/i-took-the-scenic-route-into-tech' }); return res.end();
    }
    pathname = ({ '/': '/index.html', '/work': '/projects.html', '/legal': '/legal.html', '/tools': '/tools.html', '/work-with-me': '/work-with-me.html', '/consultation': '/consultation.html', '/for-business': '/for-business.html', '/stories': '/stories.html', '/book': '/book.html', '/newsletter': '/newsletter.html' })[pathname] || pathname;
    if (/^\/stories\/[a-z0-9-]+$/.test(pathname)) pathname += '.html';
    if (pathname.split(/[\\/]/).some(part => part.startsWith('.') || ['api', 'data', 'node_modules', 'tests', 'scripts', 'migrations', 'docs'].includes(part))) {
      res.writeHead(404); return res.end();
    }
    const filename = path.resolve(root, '.' + pathname);
    if (!filename.startsWith(root + path.sep) || !types[path.extname(filename)]) { res.writeHead(404); return res.end(); }
    const content = await fs.readFile(filename);
    res.writeHead(200, { 'Content-Type': types[path.extname(filename)], 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch { res.writeHead(404); res.end(); }
}).listen(port, '127.0.0.1', () => console.log(`Local preview: http://127.0.0.1:${port}/`));
