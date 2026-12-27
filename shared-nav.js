(function (factory) {
    const shell = factory();
    if (typeof module === 'object' && module.exports) module.exports = shell;
    else { shell.ownVisits(window); shell.mount(document); }
})(function () {
    const pages = [
        ['home', 'Home', '/'], ['stories', 'Stories', '/stories'],
        ['work', 'Projects', '/projects.html'],
        ['tools', 'Tools', '/tools'],
        ['book', 'Book', '/book'], ['newsletter', 'Newsletter', '/newsletter'],
        ['offer', 'Work with me', '/work-with-me'], ['cv', 'CV', '/cv.html'],
    ];

    function header(active = '') {
        return `<nav class="site-header" aria-label="Main navigation">
    <a href="/" class="nav-name">Tamara Martinović, PhD</a>
    <div class="nav-links">${pages.filter(([key]) => key !== 'cv').map(([key, label, href]) => `
        <a href="${href}" class="nav-link${key === 'offer' ? ' nav-cta' : ''}${key === active ? ' active' : ''}"${key === active ? ' aria-current="page"' : ''}>${label}</a>`).join('')}
    </div>
    <div class="nav-right"><div class="visitor-counter" aria-live="polite"><span class="visitor-counter-label">visitors</span><output class="visitor-counter-number" id="visitorCount" aria-label="Visitor count">••••••</output></div></div>
</nav>`;
    }

    function footer() {
        return `<footer class="site-footer" id="site-footer" aria-label="Site footer">
    <div class="site-footer-inner">
        <div class="site-footer-main">
            <div class="site-footer-brand">
                <a class="site-footer-name" href="/">Tamara Martinović<span>, PhD</span></a>
                <p>AI engineering and software development.</p>
                <a class="site-footer-email" href="mailto:codewithtamara@gmail.com">codewithtamara@gmail.com</a>
            </div>
            <section class="site-footer-column" aria-labelledby="footer-explore">
                <h2 id="footer-explore">Explore</h2>
                <ul>${pages.map(([, label, href]) => `<li><a href="${href}">${label}</a></li>`).join('')}</ul>
            </section>
            <section class="site-footer-column" aria-labelledby="footer-connect">
                <h2 id="footer-connect">Connect</h2>
                <ul>
                    <li><a href="https://www.linkedin.com/in/tamaracodes/" target="_blank" rel="noopener">LinkedIn</a></li>
                    <li><a href="https://x.com/codewithtamara" target="_blank" rel="noopener">X / Twitter</a></li>
                    <li><a href="https://github.com/Tamara-Codes" target="_blank" rel="noopener">GitHub</a></li>
                </ul>
            </section>
        </div>
        <div class="site-footer-bottom">
            <p>© 2025 Tamara Martinović</p>
            <div class="site-footer-meta"><span>Based in Croatia</span><a class="site-footer-legal" href="/legal">Legal</a></div>
        </div>
    </div>
</footer>`;
    }

    // Pages contain generated HTML, so navigation is stable even before JS loads.
    // This also supports older pages that have not been regenerated yet.
    function mount(doc) {
        // iPhones only show the pressed state of a button when a touch listener exists.
        doc.addEventListener("touchstart", () => {}, { passive: true });
        if (!doc.querySelector('.site-header')) {
            const nav = doc.querySelector('nav');
            if (nav) nav.outerHTML = header();
        }
        if (!doc.querySelector('.site-footer')) {
            const existing = doc.querySelector('footer');
            if (existing) existing.outerHTML = footer();
            else doc.body.insertAdjacentHTML('beforeend', footer());
        }
    }
    // Opening any page with ?notrack leaves this browser out of Vercel Analytics; ?track counts it again.
    // This runs before Vercel's script, which reads the queued beforeSend and drops everything.
    function ownVisits(win) {
        const query = new URLSearchParams(win.location.search);
        let off;
        try {
            if (query.has('notrack')) win.localStorage.setItem('notrack', '1');
            if (query.has('track')) win.localStorage.removeItem('notrack');
            off = win.localStorage.getItem('notrack') === '1';
        } catch { return; } // Storage is blocked, so the choice cannot be kept.
        if (off) {
            win.va = win.va || function () { (win.vaq = win.vaq || []).push(arguments); };
            win.va('beforeSend', () => null);
        }
        if (query.has('notrack') || query.has('track')) {
            const note = win.document.createElement('p');
            note.setAttribute('role', 'status');
            note.textContent = off ? 'This browser is no longer counted in analytics.' : 'This browser is counted in analytics again.';
            note.style.cssText = 'position:fixed;left:1rem;right:1rem;bottom:1rem;z-index:1000;max-width:420px;margin:0 auto;padding:.85rem 1rem;border-radius:12px;background:#1a1714;color:#fffbf6;text-align:center;';
            win.document.body.append(note);
            win.setTimeout(() => note.remove(), 6000);
        }
    }
    return { header, footer, mount, ownVisits };
});
