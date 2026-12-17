import { NextRequest } from 'next/server';
import { getBackendBaseUrl, getProxyAuthHeaders, proxyResponse } from '../../../../_proxy';

export async function GET(request: NextRequest, { params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return proxyResponse(`${getBackendBaseUrl()}/api/recordings/rooms/${roomId}/active`, {
    headers: getProxyAuthHeaders(request),
  });
}
