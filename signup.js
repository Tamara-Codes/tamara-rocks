(function () {
    var setup;

    // Cloudflare's script is fetched only once someone starts using a form.
    function loadBotCheck() {
        if (!setup) {
            setup = fetch('/api/subscribe')
                .then(function (response) { return response.json(); })
                .then(function (config) {
                    if (!config.turnstile) return null;
                    return new Promise(function (resolve, reject) {
                        var script = document.createElement('script');
                        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
                        script.onload = function () { resolve(config.turnstile); };
                        script.onerror = reject;
                        document.head.append(script);
                    });
                });
            setup.catch(function () { setup = undefined; });
        }
        return setup;
    }

    // Resolves once the form holds a token, or straight away while the check is switched off.
    function botCheck(form) {
        if (!form.botCheck) {
            form.botCheck = loadBotCheck().then(function (sitekey) {
                if (!sitekey) return;
                var box = document.createElement('div');
                box.className = 'signup-check';
                form.insertBefore(box, form.querySelector('.signup-status'));
                return new Promise(function (resolve, reject) {
                    form.widget = window.turnstile.render(box, {
                        sitekey: sitekey,
                        appearance: 'interaction-only',
                        theme: 'light',
                        callback: function () { resolve(); },
                        'error-callback': function () { reject(new Error('The bot check could not load. Please refresh the page.')); },
                        'expired-callback': function () { renewBotCheck(form); }
                    });
                });
            });
            form.botCheck.catch(function () { form.botCheck = undefined; form.querySelector('.signup-check')?.remove(); });
        }
        return form.botCheck;
    }

    // A token works once, so the next attempt needs a new widget.
    function renewBotCheck(form) {
        if (form.widget === undefined) return;
        window.turnstile.remove(form.widget);
        form.querySelector('.signup-check').remove();
        form.widget = form.botCheck = undefined;
    }

    document.querySelectorAll('.signup-form').forEach(function (form) {
        var button = form.querySelector('button');
        var status = form.querySelector('.signup-status');
        var label = button.textContent;

        form.addEventListener('focusin', function () { botCheck(form).catch(function () {}); });

        form.addEventListener('submit', function (event) {
            event.preventDefault();
            var data;
            button.disabled = true;
            button.textContent = 'Sending…';
            status.textContent = '';
            status.classList.remove('is-error');

            botCheck(form)
                .then(function () {
                    data = Object.fromEntries(new FormData(form));
                    return fetch(form.getAttribute('action'), {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(data)
                    });
                })
                .then(function (response) {
                    return response.json().then(function (body) {
                        if (!response.ok) throw new Error(body.error);
                        return body;
                    });
                })
                .then(function (body) {
                    form.reset();
                    status.textContent = body.message;
                    if (window.va) window.va('event', { name: data.list === 'book' ? 'Book reservation - ' + data.edition : 'Newsletter signup - ' + data.source });
                })
                .catch(function (error) {
                    // Network and parsing errors carry browser wording, so replace them.
                    status.classList.add('is-error');
                    status.textContent = error.name === 'Error' && error.message ? error.message : 'Something went wrong. Please try again.';
                })
                .then(function () {
                    renewBotCheck(form);
                    button.disabled = false;
                    button.textContent = label;
                });
        });
    });
})();
