(function () {
    var forms = document.querySelectorAll('.course-form');
    var widgets = [];
    forms.forEach(function (form) {
        var success = form.parentElement.querySelector('.course-success');
        var status = form.querySelector('.workshop-verification-status');
        var slot = form.querySelector('.turnstile-slot');
        var btn = form.querySelector('.course-cta');
        var buttonLabel = btn.textContent;
        var token = '';
        var widgetId;
        var submitting = false;
        var emailFocused = false;
        function waiting(message) {
            token = '';
            btn.disabled = true;
            status.textContent = message;
        }
        btn.disabled = true;
        form.elements.email.addEventListener('focus', function () {
            if (!emailFocused) {
                emailFocused = true;
                trackWorkshopEvent('workshop_email_focused');
            }
        });
        widgets.push(function () {
            try {
                widgetId = window.turnstile.render(slot, {
                    sitekey: slot.dataset.sitekey,
                    action: 'workshop_signup',
                    theme: 'light',
                    size: slot.clientWidth < 300 ? 'compact' : 'flexible',
                    callback: function (value) {
                        token = value;
                        btn.disabled = submitting;
                        status.textContent = '';
                    },
                    'expired-callback': function () { waiting('Refreshing verification…'); },
                    'timeout-callback': function () { waiting('Verification timed out. Please try the check again.'); },
                    'error-callback': function () {
                        waiting('Verification could not load. Please refresh the page or email tamara@nosastra.co.');
                        return true;
                    },
                    'unsupported-callback': function () {
                        waiting('Please use another browser or email tamara@nosastra.co to sign up.');
                    },
                });
            } catch {
                waiting('Verification could not load. Please refresh the page or email tamara@nosastra.co.');
            }
        });
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            if (submitting || !token) return;
            submitting = true;
            btn.disabled = true;
            btn.textContent = 'Saving your spot…';
            btn.setAttribute('aria-busy', 'true');
            trackWorkshopEvent('workshop_submit_attempt');
            fetch(form.action, {
                method: 'POST',
                body: JSON.stringify({
                    email: form.elements.email.value,
                    localTime: window.workshopLocalTime || '',
                    _honey: form.elements._honey.value,
                    turnstileToken: token,
                }),
                headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
            })
                .then(function (r) {
                    return r.json().then(function (body) {
                        if (!r.ok) throw new Error(body.error || 'Something went wrong.');
                        return body;
                    });
                })
                .then(function (body) {
                    btn.removeAttribute('aria-busy');
                    form.style.display = 'none';
                    if (success) {
                        success.textContent = body.alreadyRegistered
                            ? 'You’re already registered. I’ll email reminders and the joining link before the workshop.'
                            : 'Check your inbox for “Confirm your email”. Open its link, then press “Confirm my email” to finish signing up. You won’t receive workshop emails until you confirm. To request another link, reload this page after five minutes.';
                        success.classList.add('show');
                    }
                    trackWorkshopEvent(body.alreadyRegistered ? 'workshop_signup_success' : 'workshop_verification_requested');
                })
                .catch(function (error) {
                    submitting = false;
                    btn.textContent = buttonLabel;
                    btn.removeAttribute('aria-busy');
                    waiting('Refreshing verification…');
                    window.turnstile.reset(widgetId);
                    trackWorkshopEvent('workshop_signup_failed');
                    alert(error.message || 'Something went wrong — please try again, or email tamara@nosastra.co');
                });
        });
    });
    window.onWorkshopTurnstileLoad = function () { widgets.forEach(function (render) { render(); }); };
    window.onWorkshopTurnstileError = function () {
        forms.forEach(function (form) {
            form.querySelector('.workshop-verification-status').textContent =
                'Verification could not load. Please refresh the page or email tamara@nosastra.co.';
        });
    };
})();
