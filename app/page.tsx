import ResidentMap from '@/components/resident-map';
import { demo } from '@/lib/server/auth';

export default function Home() {
  return <ResidentMap localDemo={demo()} />;
}
