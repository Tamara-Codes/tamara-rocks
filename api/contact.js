const TO_EMAIL = 'codewithtamara@gmail.com';
const DEFAULT_FROM = 'tamara.rocks <contact@tamara.rocks>';
const LIMITS = { name: 100, email: 200, business: 200, message: 5000 };

module.exports = async function contact(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};

  // Bots fill the hidden field. Report success so they do not retry.
  if (body._honey) return res.status(200).json({ ok: true });

  const session = body.topic === 'session';
  const project = body.topic === 'project';
  const fields = {};
  for (const [key, limit] of Object.entries(LIMITS)) {
    const value = typeof body[key] === 'string' ? body[key].trim() : '';
    if (!value && !((session || project) && key === 'business')) return res.status(400).json({ error: 'Please fill in all the fields.' });
    if (value.length > limit) return res.status(400).json({ error: `The ${key} field is too long.` });
    fields[key] = value;
  }
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(fields.email)) {
    return res.status(400).json({ error: 'Please check your email address.' });
  }

  // Optional details for development enquiries.
  let extras = '';
  if (project) {
    for (const [key, label] of [['company', 'Company']]) {
      const value = typeof body[key] === 'string' ? body[key].trim() : '';
      if (value.length > 200) return res.status(400).json({ error: `The ${key} field is too long.` });
      if (value) extras += `\n${label}: ${value}`;
    }
  }

  if (!process.env.RESEND_API_KEY) {
    console.error('Contact form: RESEND_API_KEY is not set.');
    return res.status(503).json({ error: 'The form is not available right now.' });
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || DEFAULT_FROM,
        to: TO_EMAIL,
        reply_to: fields.email,
        subject: session ? 'Session request from tamara.rocks'
          : project ? 'Project enquiry from tamara.rocks' : 'New inquiry from tamara.rocks',
        // Plain text only, so visitor input is never rendered as HTML.
        text: `Name: ${fields.name}\nEmail: ${fields.email}${session || project ? '' : `\nBusiness: ${fields.business}`}${extras}\n\n${fields.message}`
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error(`Resend ${response.status}: ${await response.text()}`);
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error('Contact form failed:', error);
    return res.status(502).json({ error: 'Your message could not be sent.' });
  }
};
