import { config } from '../config.js';

export function notFoundHandler(_req, res) {
  res.status(404).json({ error: 'Endpoint not found' });
}

export function errorHandler(err, _req, res, _next) {
  const status = Number(err.statusCode || err.status || 500);

  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'Photo must be 5 MB or smaller.' });
  }
  if (err.name === 'ZodError') {
    return res.status(400).json({
      error: err.issues?.[0]?.message || 'Validation failed',
      issues: err.issues?.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }

  if (status >= 500) {
    console.error('[SERVER_ERROR]', err);
  }

  return res.status(status).json({
    error: status >= 500 && config.isProd ? 'An unexpected server error occurred.' : err.message || 'Request failed',
  });
}
