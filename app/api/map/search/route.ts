import { search } from '@/lib/data';
import { params, searchQuery } from '@/lib/domain/input';
import { failure } from '@/lib/server/http';
export async function GET(request: Request) {
  try {
    return Response.json(await search(params(request, searchQuery).q));
  } catch (e) {
    return failure(e);
  }
}
