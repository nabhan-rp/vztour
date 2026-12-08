import { NextRequest, NextResponse } from 'next/server';
import { isValidMediaObjectKey, readTourMediaObject } from '@/lib/d1-router';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ key: string[] }> }
) {
  const { key } = await context.params;
  const objectKey = Array.isArray(key) ? key.join('/') : '';

  if (!isValidMediaObjectKey(objectKey)) {
    return NextResponse.json({ ok: false, error: 'Kunci media tidak valid.' }, { status: 400 });
  }

  const media = await readTourMediaObject(objectKey);
  if (!media) {
    return NextResponse.json({ ok: false, error: 'Foto wisata tidak ditemukan.' }, { status: 404 });
  }

  const bodyBytes = media.bytes.buffer.slice(
    media.bytes.byteOffset,
    media.bytes.byteOffset + media.bytes.byteLength
  ) as ArrayBuffer;

  return new NextResponse(bodyBytes, {
    status: 200,
    headers: {
      'Content-Type': media.contentType,
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
