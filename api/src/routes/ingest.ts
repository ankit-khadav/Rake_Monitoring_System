import { Router } from 'express';
import { ZodError } from 'zod';
import { ingest } from '../services/tracking.js';
import { getIo } from '../socket.js';

export const ingestRouter = Router();

ingestRouter.post('/', async (req, res) => {
  try {
    const event = await ingest(req.body);
    getIo().emit('position', event);
    res.json({ ok: true, event });
  } catch (err) {
    if (err instanceof ZodError) {
      res.status(400).json({ errors: err.errors });
      return;
    }
    console.error('Ingest error:', err);
    res.status(500).json({ error: 'internal error' });
  }
});
