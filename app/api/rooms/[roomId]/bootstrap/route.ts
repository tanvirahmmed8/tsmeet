import { NextRequest } from 'next/server';
import { getBackendBaseUrl, proxyResponse } from '../../../_proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ roomId: string }> }
) {
  const { roomId } = await params;
  const auth = request.headers.get('authorization');
  const cookie = request.headers.get('cookie');

  return proxyResponse(`${getBackendBaseUrl()}/api/rooms/${encodeURIComponent(roomId)}/bootstrap`, {
    method: 'GET',
    headers: {
      ...(auth ? { Authorization: auth } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
  });
}
