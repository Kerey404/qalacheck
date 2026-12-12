import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { manager } from '@/lib/server/auth';
import Dashboard from '@/components/hoa/dashboard';
export default async function Page() {
  let localDemo: boolean;
  try {
    localDemo = (await manager(await headers())) === null;
  } catch {
    redirect('/login');
  }
  return <Dashboard localDemo={localDemo} />;
}
