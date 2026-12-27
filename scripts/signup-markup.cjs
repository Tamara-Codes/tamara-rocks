// The newsletter signup block. Story pages get it from build-stories.cjs.
const form = ({ list, source, button, fields = '' }) => `<form class="signup-form" action="/api/subscribe" method="post">
            <input type="hidden" name="list" value="${list}">
            <input type="hidden" name="source" value="${source}">
            <input class="signup-honey" type="text" name="_honey" tabindex="-1" autocomplete="off" aria-hidden="true">${fields}
            <label class="sr-only" for="signup-email">Email address</label>
            <input id="signup-email" type="email" name="email" placeholder="Your email" autocomplete="email" maxlength="254" required>
            <button class="offer-button signup-button" type="submit">${button}</button>
            <p class="signup-status" role="status"></p>
        </form>`;

const newsletter = source => `<section class="signup" aria-labelledby="newsletter-heading">
        <h2 id="newsletter-heading">The Luck Experiment</h2>
        <p class="signup-subtitle">Building products. Finding customers. Making mistakes.</p>
        <p>Every week, I share my real business experiments, what worked, what failed and what you can learn from them.</p>
        ${form({ list: 'newsletter', source, button: 'Subscribe' })}
        <p class="signup-note">Free to read. Unsubscribe anytime. <a href="/legal#privacy">Privacy</a></p>
    </section>`;

module.exports = { form, newsletter };
