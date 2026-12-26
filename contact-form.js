(function () {
    var form = document.querySelector('.contact-form');
    if (!form) return;
    var button = form.querySelector('.form-submit');
    var status = form.querySelector('.form-status');
    var label = button.textContent;

    form.addEventListener('submit', function (event) {
        event.preventDefault();
        button.disabled = true;
        button.textContent = 'Sending…';
        status.textContent = '';

        fetch(form.getAttribute('action'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.fromEntries(new FormData(form)))
        })
            .then(function (response) {
                if (!response.ok) {
                    return response.json().then(function (body) { throw new Error(body.error); });
                }
                var topic = new FormData(form).get('topic');
                if (window.va) window.va('event', { name: 'Enquiry sent', data: { topic: topic || 'general' } });
                form.reset();
                status.textContent = 'Thank you, your message is on its way. I’ll get back to you.';
            })
            .catch(function (error) {
                // Network and parsing errors carry browser wording, so replace them.
                var reason = error.name === 'Error' && error.message ? error.message : 'Your message could not be sent.';
                status.textContent = reason + ' You can also email me using the link below.';
            })
            .then(function () {
                button.disabled = false;
                button.textContent = label;
            });
    });
})();
