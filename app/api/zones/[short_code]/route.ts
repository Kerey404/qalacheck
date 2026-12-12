import { params, zoneCode } from '@/lib/domain/input';
import { failure, problem } from '@/lib/server/http';
import { z } from 'zod';
import { getZone, nearby } from '@/lib/data';

export async function GET(request: Request, context: { params: Promise<{ short_code: string }> }) {
  try {
    const { nearby: near } = params(request, z.strictObject({ nearby: z.literal('').optional() }));
    const zone = await getZone(zoneCode.parse((await context.params).short_code.toUpperCase()));
    if (!zone) return problem('wrongCode', 404);
    const testRun = process.env.QALACHECK_TEST_RUN;
    return Response.json(near !== undefined ? await nearby(zone) : zone, {
      headers: testRun && /^[0-9a-f-]{36}$/.test(testRun) && zone.demo ? { 'X-Test-Run': testRun } : {},
    });
  } catch (e) {
    return failure(e);
  }
}
