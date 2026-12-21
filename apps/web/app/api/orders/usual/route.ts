import { forward } from '@/lib/respond';

export const dynamic = 'force-dynamic';

export const GET = () => forward('/orders/usual');
