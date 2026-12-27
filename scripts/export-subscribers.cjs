// Prints the active list as CSV, ready to import into Resend:
//   node --env-file=.env.local scripts/export-subscribers.cjs newsletter > subscribers.csv
//   node --env-file=.env.local scripts/export-subscribers.cjs book > waitlist.csv
const { neon } = require('@neondatabase/serverless');

async function main() {
  const list = process.argv[2] || 'newsletter';
  if (!['newsletter', 'book'].includes(list)) throw new Error('Choose newsletter or book.');
  const sql = neon(process.env.DATABASE_URL);
  const rows = await sql`SELECT email, subscribed_at, source, edition FROM email_signups
    WHERE list = ${list} AND status = 'active' ORDER BY subscribed_at`;
  // Quoted, and a leading formula character is defused for spreadsheet apps.
  const cell = value => `"${String(value).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  console.log(['email,subscribed_at,source,edition', ...rows.map(row =>
    [row.email, new Date(row.subscribed_at).toISOString(), row.source, row.edition || ''].map(cell).join(','))].join('\n'));
  console.error(`${rows.length} active on ${list}.`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
