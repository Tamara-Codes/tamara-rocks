// The confirm and unsubscribe links in emails. Opening one only shows a button, because mail
// scanners open links too. Pressing it, or a mail client's one-click unsubscribe, makes the change.
const signups = require('./_signups.js');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const confirmedPage = (res, list) => list === 'book'
  ? signups.sendPage(res, 200, 'You’re on the waitlist', 'Thank you. I’ll email you when there’s news about the book.')
  : signups.sendPage(res, 200, 'You’re subscribed', 'Thank you. The next edition of The Luck Experiment will land in your inbox.');

module.exports = async function subscription(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return signups.sendPage(res, 405, 'Not allowed', 'Please use the link from your email.');
  }

  const url = new URL(req.url, 'http://localhost');
  const [action, id, sig] = ['action', 'id', 'sig'].map(key => url.searchParams.get(key) || '');
  if (!signups.configured()) {
    return signups.sendPage(res, 503, 'Not available', 'Please try again later.');
  }
  if (!['confirm', 'unsubscribe'].includes(action) || !UUID.test(id) || !signups.validLink(action, id, sig)) {
    return signups.sendPage(res, 400, 'This link doesn’t work', 'Please use the complete link from your email.');
  }

  if (req.method === 'GET') {
    const button = { url: `${url.pathname}${url.search}`, label: action === 'confirm' ? 'Confirm my email' : 'Unsubscribe' };
    return action === 'confirm'
      ? signups.sendPage(res, 200, 'One more step', 'Press the button to confirm your signup.', button)
      : signups.sendPage(res, 200, 'Unsubscribe', 'Press the button to stop these emails.', button);
  }

  try {
    const sql = signups.database();
    if (action === 'confirm') {
      const [confirmed] = await sql`
        UPDATE email_signups SET status = 'active', subscribed_at = now()
        WHERE id = ${id} AND status = 'pending' RETURNING email, list`;
      if (confirmed) await signups.syncSegment(confirmed.list, confirmed.email, true);
      else {
        const [row] = await sql`SELECT status, list FROM email_signups WHERE id = ${id}`;
        if (row?.status !== 'active') {
          return signups.sendPage(res, 410, 'This link has expired', 'Sign up again and I’ll send you a new one.');
        }
        return confirmedPage(res, row.list);
      }
      return confirmedPage(res, confirmed.list);
    }

    const [row] = await sql`
      UPDATE email_signups SET status = 'unsubscribed', unsubscribed_at = COALESCE(unsubscribed_at, now())
      WHERE id = ${id} RETURNING email, list`;
    if (row) await signups.syncSegment(row.list, row.email, false);
    return signups.sendPage(res, 200, 'You’re unsubscribed', 'You won’t get these emails again.');
  } catch (error) {
    console.error('Subscription link failed:', error);
    return signups.sendPage(res, 500, 'Something went wrong', 'Please try the link again in a few minutes.');
  }
};
