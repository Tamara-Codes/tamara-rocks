// Custom events for Vercel Web Analytics: story reads, button clicks and testimonials seen.
(function () {
    // Holds events until Vercel's script has loaded.
    window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    function track(name, data) { window.va('event', { name: name, data: data }); }

    // The button and where it sits are part of the event name, so the events list shows them.
    var buttons = [
        ['.hero-route-secondary', 'Home: top Work with me button'],
        ['.way-mint', 'Home: consultations card'],
        ['.way-lavender', 'Home: business card'],
        ['.offer-choice-session', 'Work with me: consultation card'],
        ['.offer-choice-business', 'Work with me: business card'],
        ['.offer-hero [data-topic="session"]', 'Consultation: top button'],
        ['.offer-session [data-topic="session"]', 'Consultation: price block button'],
        ['.offer-hero [data-topic="project"]', 'Business: top button']
    ];
    document.addEventListener('click', function (event) {
        buttons.forEach(function (button) {
            if (event.target.closest(button[0])) track('Click - ' + button[1]);
        });
        var link = event.target.closest('.client-service');
        if (link) track('Client link click', { client: link.parentElement.querySelector('.client-name').textContent });
    });

    // A story counts as read once its end has been on screen and the page has been open,
    // in front, for 30 seconds. Opening it or scrolling straight down is not enough.
    var story = document.querySelector('.story-body');
    if (story && story.lastElementChild) {
        var reachedEnd = false;
        var seconds = 0;
        new IntersectionObserver(function (entries, observer) {
            if (entries[0].isIntersecting) { reachedEnd = true; observer.disconnect(); }
        }).observe(story.lastElementChild);
        var reading = setInterval(function () {
            if (document.visibilityState === 'visible') seconds += 1;
            if (reachedEnd && seconds >= 30) {
                clearInterval(reading);
                track('Story read', { story: location.pathname.split('/').pop().replace(/\.html$/, '') });
            }
        }, 1000);
    }

    // Testimonials count as seen when one stays mostly on screen for 3 seconds.
    var quotes = document.querySelectorAll('.testimonials .quote');
    if (quotes.length) {
        var onScreen = new Set();
        var timer;
        var seen = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) onScreen.add(entry.target); else onScreen.delete(entry.target);
            });
            if (!onScreen.size) {
                clearTimeout(timer);
                timer = undefined;
            } else if (!timer) {
                timer = setTimeout(function () { seen.disconnect(); track('Testimonials seen'); }, 3000);
            }
        }, { threshold: 0.6 });
        quotes.forEach(function (quote) { seen.observe(quote); });
    }
})();
