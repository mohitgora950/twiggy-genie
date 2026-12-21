import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AccountForm } from '@/components/account-form';
import { Logo } from '@/components/logo';
import { readProfile } from '@/lib/session';

export const metadata = { title: 'Your profile · Twiggy Genie' };

export default async function ProfilePage() {
  const profile = await readProfile();
  if (!profile) redirect('/login');
  return (
    <main className="mx-auto max-w-xl px-5 py-6">
      <header className="flex items-center justify-between">
        <Logo />
        <Link href="/chat" className="font-semibold text-leaf underline">
          Back to the chat
        </Link>
      </header>
      <h1 className="mt-10 mb-8 text-3xl font-bold tracking-tight">Your profile</h1>
      <AccountForm profile={profile} />
    </main>
  );
}
