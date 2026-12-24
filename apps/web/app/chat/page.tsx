import { redirect } from 'next/navigation';
import { Chat } from '@/components/chat';
import { readProfile } from '@/lib/session';

export const metadata = { title: 'Chat · Twiggy Genie' };

export default async function ChatPage() {
  const profile = await readProfile();
  if (!profile) redirect('/login');
  return <Chat profile={profile} />;
}
