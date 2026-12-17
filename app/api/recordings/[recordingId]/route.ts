import { NextRequest } from 'next/server';
import { getBackendBaseUrl, getProxyAuthHeaders, proxyResponse } from '../../_proxy';

export const dynamic = 'force-dynamic';

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ recordingId: string }> }
) {
  const { recordingId } = await context.params;
  const backend = getBackendBaseUrl();
  return proxyResponse(`${backend}/api/recordings/${recordingId}`, {
    method: 'DELETE',
    headers: getProxyAuthHeaders(request),
  });
}
