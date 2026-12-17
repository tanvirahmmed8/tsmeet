import { NextRequest } from 'next/server';
import { getBackendBaseUrl, getProxyAuthHeaders, proxyResponse } from '../../../_proxy';

export async function POST(request: NextRequest) {
  return proxyResponse(`${getBackendBaseUrl()}/api/recordings/sessions/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getProxyAuthHeaders(request) },
    body: await request.text(),
  });
}
