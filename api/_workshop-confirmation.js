const { createHash } = require('crypto');
const { renderEmail } = require('./_email');
const { unsubscribeUrl } = require('./_unsubscribe');

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function verificationEmail(email, token, env = process.env) {
  return {
    subject: 'Confirm your email — AI Demystified workshop',
    html: renderEmail({
      title: 'Confirm your workshop signup',
      eyebrow: 'Free live AI workshop',
      heading: 'One quick confirmation.',
      intro: 'Please confirm your email address to finish signing up for AI Demystified.',
      panelLabel: 'Confirm your email',
      panelText: 'Your signup is pending. Open the link below, then press “Confirm my email” on the page.',
      buttonLabel: 'Confirm my email',
      buttonUrl: `https://www.tamara.rocks/api/workshop-confirm?token=${token}`,
      panelNote: 'This link expires in 24 hours. You’ll receive the workshop confirmation, reminders and joining link only after confirming. If you didn’t request this, ignore this email.',
      footer: 'This verification email was requested for a workshop signup at tamara.rocks.',
      unsubscribeUrl: unsubscribeUrl(email, env),
    }),
  };
}

function workshopEmail(email, env = process.env) {
  return {
    subject: 'Your spot is saved — AI Demystified workshop',
    html: renderEmail({
      title: 'Your workshop spot is saved',
      eyebrow: '✦ Free live AI workshop',
      heading: 'Thanks for joining!',
      intro: 'Your spot is saved for AI Demystified — a free, practical 45-minute live workshop on context windows, RAG, hallucinations and prompting.',
      panelLabel: 'Save the date',
      panelText: 'Thursday, 26 November 2026 at 18:00 CET (Central European Time).',
      panelNote: 'I’ll send you another email with the joining link before the workshop. Looking forward to seeing you there!',
      footer: 'You received this because you confirmed your email for the AI workshop at tamara.rocks.',
      unsubscribeUrl: unsubscribeUrl(email, env),
    }),
  };
}

module.exports = { hashToken, verificationEmail, workshopEmail };
