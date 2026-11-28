import { getAIProvider } from './_lib/ai-provider.js';
import { applyCorsHeaders, type ApiRequest, type ApiResponse } from './_lib/http.js';

export default function handler(req: ApiRequest, res: ApiResponse): void {
  applyCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const provider = getAIProvider();
  res.status(200).json(provider.getStatus());
}
