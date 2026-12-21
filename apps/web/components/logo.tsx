import Link from 'next/link';

export function Logo() {
  return (
    <Link href="/" className="inline-flex items-center gap-2 text-lg font-bold">
      <svg viewBox="0 0 24 24" className="size-6 text-leaf" fill="none" aria-hidden="true">
        <path d="M12 22V9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <path d="M12 12C12 7 8.5 4 3 4c0 5.5 3.5 8 9 8Z" fill="currentColor" />
        <path d="M12 15c0-4 2.8-6.5 8-6.5 0 4.5-3 6.5-8 6.500Z" fill="currentColor" opacity=".55" />
      </svg>
      Twiggy Genie
    </Link>
  );
}
