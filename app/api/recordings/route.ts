import { NextRequest } from 'next/server';
import { getBackendBaseUrl, getProxyAuthHeaders, proxyResponse } from '../_proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const backend = getBackendBaseUrl();
  return proxyResponse(`${backend}/api/recordings`, {
    method: 'GET',
    headers: getProxyAuthHeaders(request),
  });
}
