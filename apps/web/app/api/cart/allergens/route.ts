import { forward } from '@/lib/respond';

/** The user clears allergens they mentioned in chat. Genie has no tool for this. */
export const DELETE = () => forward('/cart/allergens', { method: 'DELETE' });
