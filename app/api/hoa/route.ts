import { workspace, apply, presentation } from '@/lib/hoa/server';
import { commandSchema } from '@/lib/hoa/validate';
import { workspaceQuery, params } from '@/lib/domain/input';
import { acceptWrite, failure, multipart, problem } from '@/lib/server/http';
import { maxPdf } from '@/lib/server/media';
import { consume } from '@/lib/server/rate';

const headers = { 'Cache-Control': 'private, no-store' };
export async function GET(request: Request) {
  try {
    const scope = await workspace(request, params(request, workspaceQuery).court);
    return Response.json(presentation(scope.board), { headers });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    const scope = await workspace(request, params(request, workspaceQuery).court);
    acceptWrite(request, 'hoa');
    if (!(await consume(request, 'requests'))) return problem('limit', 429);
    const form = await multipart(request, maxPdf + 32768, ['command', 'photo', 'document']);
    const raw = form.get('command');
    if (typeof raw !== 'string' || raw.length > 24576) return problem('invalidCommand', 400);
    const cmd = commandSchema.parse(JSON.parse(raw));
    const repair = cmd.kind === 'repair';
    const file = form.get(repair ? 'photo' : 'document');
    if (form.has(repair ? 'document' : 'photo') || (file !== null && !(file instanceof File)))
      return problem('invalidCommand', 400);
    return Response.json(presentation(await apply(request, scope, cmd, file ?? undefined)), {
      headers,
    });
  } catch (e) {
    return failure(e);
  }
}
