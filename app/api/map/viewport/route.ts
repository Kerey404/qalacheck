import { viewport } from '@/lib/data';
import { params, viewportQuery } from '@/lib/domain/input';
import { failure } from '@/lib/server/http';
export async function GET(request: Request) {
  try {
    return Response.json(await viewport(params(request, viewportQuery).bbox));
  } catch (e) {
    return failure(e);
  }
}
