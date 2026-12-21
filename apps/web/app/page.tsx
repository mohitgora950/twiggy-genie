import Link from 'next/link';
import { redirect } from 'next/navigation';
import { GuestButton } from '@/components/guest-button';
import { Logo } from '@/components/logo';
import { readProfile } from '@/lib/session';

const PROMISES = [
  ['Knows what you cannot eat', 'Allergens and diet are checked on every dish, in code.'],
  [
    'Never orders by surprise',
    'You see the full price first. Nothing is ordered until you say yes.',
  ],
  ['Speaks like you do', 'English, Hinglish or Hindi: “kuch spicy do, 300 ke andar”.'],
];

export default async function HomePage() {
  // An expired login, or an API that is still waking up, must not hide this page.
  if (await readProfile().catch(() => null)) redirect('/chat');
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col px-5 py-6">
      <header className="flex items-center justify-between">
        <Logo />
        <nav className="flex gap-5 font-semibold">
          <Link href="/login" className="hover:text-leaf">
            Log in
          </Link>
          <Link href="/signup" className="hover:text-leaf">
            Sign up
          </Link>
        </nav>
      </header>
      <section className="my-auto py-14">
        <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-balance sm:text-6xl">
          Tell Genie what you feel like eating.
        </h1>
        <p className="mt-5 max-w-xl text-lg text-quiet">
          “Something spicy under ₹300, no peanuts, here in 30 minutes.” Genie finds it, checks it,
          and orders it once you agree.
        </p>
        <div className="mt-8">
          <GuestButton />
          <p className="mt-3 text-sm text-quiet">
            You start as a vegetarian in Bengaluru with a peanut allergy and a ₹500 budget. You can
            change that in your profile.
          </p>
        </div>
      </section>
      <ul className="grid gap-6 border-t border-line pt-8 sm:grid-cols-3">
        {PROMISES.map(([title, text]) => (
          <li key={title}>
            <h2 className="font-semibold">{title}</h2>
            <p className="mt-1 text-quiet">{text}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
