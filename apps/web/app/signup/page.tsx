import Link from 'next/link';
import { AccountForm } from '@/components/account-form';
import { Logo } from '@/components/logo';

export const metadata = { title: 'Sign up · Twiggy Genie' };

export default function SignupPage() {
  return (
    <main className="mx-auto max-w-xl px-5 py-6">
      <Logo />
      <h1 className="mt-10 text-3xl font-bold tracking-tight">Create your account</h1>
      <p className="mt-2 mb-8 text-quiet">
        Already have one?{' '}
        <Link href="/login" className="font-semibold text-leaf underline">
          Log in
        </Link>
      </p>
      <AccountForm />
    </main>
  );
}
