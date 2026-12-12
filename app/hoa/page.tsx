import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { manager } from '@/lib/server/auth';
import Dashboard from '@/components/hoa/dashboard';
export default async function Page() {
  try {
    await manager(await headers());
  } catch {
    redirect('/login');
  }
  return <Dashboard />;
}
