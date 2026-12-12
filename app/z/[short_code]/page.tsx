import ResidentMap from '@/components/resident-map';
import { getZone } from '@/lib/data';
import { MissingCourt } from '@/components/missing-court';

export const dynamic = 'force-dynamic';

export default async function ZonePage({ params }: { params: Promise<{ short_code: string }> }) {
  const code = (await params).short_code.toUpperCase();
  // Only a definitive lookup miss means the courtyard is unregistered.
  const zone = await getZone(code).catch(() => undefined);
  if (zone === null) return <MissingCourt key={code} code={code} />;
  return <ResidentMap key={code} code={code} initial={zone} />;
}
