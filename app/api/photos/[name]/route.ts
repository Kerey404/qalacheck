import { params, noParams } from '@/lib/domain/input';
import { failure, problem } from '@/lib/server/http';
import { z } from 'zod';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { mockFolder } from '@/lib/mock-reports';
import { base } from '@/lib/data';

export async function GET(_: Request, context: { params: Promise<{ name: string }> }) {
  try {
    params(_, noParams);
    const name = z
      .string()
      .regex(/^[a-f0-9]{64}\.webp$/)
      .parse((await context.params).name);
    if (base || process.env.NODE_ENV === 'production') return problem('missing', 404);
    const data = await readFile(path.join(mockFolder, name));
    return new Response(new Uint8Array(data), {
      headers: {
        'Content-Type': 'image/webp',
        'Content-Disposition': 'attachment; filename="photo.webp"',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return problem('missing', 404);
    return failure(e);
  }
}
