import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/dist/app.js';

const app = createApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    const url = new URL(req.url, 'http://localhost');
    const rewrittenPath = url.searchParams.get('__vercel_path');
    if (rewrittenPath !== null) {
      url.searchParams.delete('__vercel_path');
      const query = url.searchParams.toString();
      const targetPath =
        url.pathname === '/api' || url.pathname === '/api/index' || url.pathname === '/api/index.ts'
          ? `/api/${rewrittenPath.replace(/^\/+/, '')}`
          : url.pathname;
      req.url = `${targetPath}${query ? `?${query}` : ''}`;
    }
  }
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
