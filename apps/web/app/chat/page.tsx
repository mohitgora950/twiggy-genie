import { redirect } from 'next/navigation';
import { Chat } from '@/components/chat';
import { readProfile } from '@/lib/session';

export default async function ChatPage() {
  const profile = await readProfile();
  if (!profile) redirect('/login');
  return <Chat profile={profile} />;
}
