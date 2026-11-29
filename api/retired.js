module.exports = function retired(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(410).json({ error: 'This service is no longer available.' });
};
