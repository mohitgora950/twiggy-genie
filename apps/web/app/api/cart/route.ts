import { forward } from '@/lib/respond';

export const dynamic = 'force-dynamic';

export const GET = () => forward('/cart');

export const DELETE = () => forward('/cart', { method: 'DELETE' });
