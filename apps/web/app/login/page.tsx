import Link from 'next/link';
import { LoginForm } from '@/components/login-form';
import { Logo } from '@/components/logo';

export const metadata = { title: 'Log in · Twiggy Genie' };

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-md px-5 py-6">
      <Logo />
      <h1 className="mt-10 text-3xl font-bold tracking-tight">Welcome back</h1>
      <p className="mt-2 mb-8 text-quiet">
        New here?{' '}
        <Link href="/signup" className="font-semibold text-leaf underline">
          Create an account
        </Link>
      </p>
      <LoginForm />
    </main>
  );
}
