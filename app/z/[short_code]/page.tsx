import ResidentMap from '@/components/resident-map';
import { getZone, viewport } from '@/lib/data';
import { demo } from '@/lib/server/auth';
import { id } from '@/lib/domain/input';
import { MissingCourt } from '@/components/missing-court';

export const dynamic = 'force-dynamic';

export default async function ZonePage({
  params,
  searchParams,
}: {
  params: Promise<{ short_code: string }>;
  searchParams: Promise<{ issue?: string | string[] }>;
}) {
  const code = (await params).short_code.toUpperCase();
  const { issue } = await searchParams;
  const parsed = id.safeParse(
    typeof issue === 'string' && /^\d{1,10}$/.test(issue) ? Number(issue) : undefined,
  );
  const historyIssue = parsed.data;
  const localDemo = demo();
  // Only a definitive lookup miss means the courtyard is unregistered.
  let zone = await getZone(code).catch(() => undefined);
  if (zone === null) return <MissingCourt key={code} code={code} localDemo={localDemo} />;
  if (zone && historyIssue && !zone.issues.some((item) => item.human_id === historyIssue)) {
    // A resident can attach evidence to an open issue in an adjacent zone.
    const { lng, lat } = zone;
    const pins = await viewport([lng - 0.0004, lat - 0.0004, lng + 0.0004, lat + 0.0004]).catch(
      () => undefined,
    );
    const adjacent = pins?.issues.find((pin) => pin.human_id === historyIssue)?.short_code;
    if (adjacent && adjacent !== code) {
      const resolved = await getZone(adjacent).catch(() => null);
      if (resolved?.issues.some((item) => item.human_id === historyIssue)) zone = resolved;
    }
  }
  const selectedCode = zone?.short_code ?? code;
  return (
    <ResidentMap
      key={selectedCode + ':' + (historyIssue ?? '')}
      code={selectedCode}
      initial={zone}
      historyIssue={historyIssue}
      localDemo={localDemo}
    />
  );
}
