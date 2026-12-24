'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { chatError, isChatLimit, rupees, send } from '@/lib/client';
import { findPendingOrder } from '@/lib/order-gate';
import { toolCalls, type Cart, type GenieMessage, type Profile, type Usual } from '@/lib/types';
import { CartPanel } from './cart-panel';
import { Composer } from './composer';
import { ideasFor } from './ideas';
import { Logo } from './logo';
import { Message } from './message';

const IDEAS = [
  'Something spicy under ₹300 in 30 minutes',
  'Mujhe kuch meetha khana hai',
  'Biryani, but I am allergic to dairy',
];

const transport = new DefaultChatTransport<GenieMessage>({
  api: '/api/chat',
  // Genie reads no more than this, so a long chat does not make every request bigger.
  prepareSendMessagesRequest: ({ messages }) => ({ body: { messages: messages.slice(-40) } }),
});

function finishedCalls(messages: GenieMessage[]): number {
  return messages.flatMap(toolCalls).filter((call) => call.output !== undefined).length;
}

/** Keeps the chat when the page is reloaded, for as long as the tab is open. */
function useSavedMessages(
  key: string,
  messages: GenieMessage[],
  setMessages: (messages: GenieMessage[]) => void,
) {
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? '[]') as GenieMessage[];
      if (saved.length > 0) setMessages(saved);
    } catch {
      sessionStorage.removeItem(key);
    }
  }, [key, setMessages]);
  // Also while Genie writes: a reload must never hide an order that was just placed.
  useEffect(() => {
    if (messages.length === 0) return;
    try {
      sessionStorage.setItem(key, JSON.stringify(messages));
    } catch {
      // The storage is full. The chat still works, it only will not survive a reload.
    }
  }, [key, messages]);
}

function useGenie() {
  return useChat<GenieMessage>({ transport, experimental_throttle: 50 });
}

export function Chat({ profile }: { profile: Profile }) {
  const { messages, sendMessage, setMessages, regenerate, stop, status, error, clearError } =
    useGenie();
  const storageKey = `genie:${profile.id}`;
  useSavedMessages(storageKey, messages, setMessages);
  const busy = status === 'submitted' || status === 'streaming';

  const [cart, setCart] = useState<Cart | null>(null);
  const loadCart = useCallback(async () => {
    const answer = await send<{ cart: Cart }>('GET', '/api/cart').catch(() => null);
    if (answer) setCart(answer.cart);
  }, []);
  // Again after every finished tool call, and at the end of a turn.
  const calls = finishedCalls(messages);
  useEffect(() => void loadCart(), [loadCart, calls, busy]);

  const [usual, setUsual] = useState<Usual | null>(null);
  const [ideas, setIdeas] = useState(IDEAS);
  const isNew = messages.length === 0;
  // In the browser only: the server may have built the page at another hour.
  useEffect(() => {
    if (isNew) setIdeas([...ideasFor(new Date()), ...IDEAS]);
  }, [isNew]);
  useEffect(() => {
    if (!isNew) return;
    send<{ usual: Usual | null }>('GET', '/api/orders/usual')
      .then((answer) => setUsual(answer.usual))
      .catch(() => setUsual(null));
  }, [isNew]);

  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (messages.length > 0) end.current?.scrollIntoView({ block: 'end' });
  }, [messages, busy]);

  const say = (text: string) => {
    if (busy) return;
    clearError();
    void sendMessage({ text });
  };
  /** Never repeats tool calls that already ran: "add two" must not become four. */
  const retry = () => {
    clearError();
    const last = messages.at(-1);
    if (last?.role === 'assistant' && toolCalls(last).length > 0) {
      void sendMessage({ text: 'Please continue.' });
    } else {
      void regenerate();
    }
  };
  const startNewChat = () => {
    clearError();
    sessionStorage.removeItem(storageKey);
    setMessages([]);
  };
  const forgetAllergens = async () => {
    await send('DELETE', '/api/cart/allergens').catch(() => undefined);
    await loadCart();
  };
  const clearCart = async () => {
    await send('DELETE', '/api/cart').catch(() => undefined);
    await loadCart();
  };
  const logOut = async () => {
    sessionStorage.clear();
    await send('POST', '/api/auth/logout').catch(() => undefined);
    window.location.assign('/');
  };

  // An empty cart cannot be ordered, even if the last reply still shows its preview.
  const pending = busy || cart?.items.length === 0 ? null : findPendingOrder(messages);
  const panel = (
    <CartPanel
      cart={cart}
      profile={profile}
      onClear={busy ? undefined : clearCart}
      onForgetAllergens={forgetAllergens}
    />
  );
  const count = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

  return (
    <div className="mx-auto grid h-dvh max-w-6xl grid-rows-[auto_1fr] px-4 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-x-8">
      <header className="flex items-center justify-between gap-4 py-4 lg:col-span-2">
        <Logo />
        <nav className="flex items-center gap-4 text-sm font-semibold sm:gap-5">
          {messages.length > 0 && !busy && (
            <button type="button" className="hover:text-leaf" onClick={startNewChat}>
              New chat
            </button>
          )}
          <Link href="/profile" className="hover:text-leaf">
            Profile
          </Link>
          <button type="button" className="hover:text-leaf" onClick={logOut}>
            Log out
          </button>
        </nav>
      </header>

      <main className="flex min-h-0 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          {messages.length === 0 ? (
            <div className="py-10">
              <h1 className="text-3xl font-bold tracking-tight">What are you hungry for?</h1>
              <p className="mt-2 text-quiet">
                Say it any way you like. Genie shows the full price and waits for your yes.
              </p>
              {usual && (
                <button
                  type="button"
                  className="button-primary mt-6 max-w-full text-left whitespace-normal"
                  onClick={() => say(`My usual from ${usual.restaurant.name}, please`)}
                >
                  {usual.times_ordered > 1 ? 'Your usual' : 'Order again'} from{' '}
                  {usual.restaurant.name}: {usual.items.map((item) => item.name).join(', ')}
                </button>
              )}
              <ul className="mt-6 flex flex-wrap gap-2">
                {ideas.map((idea) => (
                  <li key={idea}>
                    <button
                      type="button"
                      className="button-quiet text-left text-sm"
                      onClick={() => say(idea)}
                    >
                      {idea}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="space-y-6 pb-6" role="log" aria-label="Chat with Genie">
              {messages.map((message, i) => (
                <Message
                  key={message.id}
                  message={message}
                  active={busy && i === messages.length - 1}
                />
              ))}
              {busy && <Thinking />}
              {pending && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="button-primary"
                    onClick={() =>
                      say(
                        pending.askedTwice
                          ? `Yes, I confirm ${rupees(pending.total)}`
                          : 'Yes, place the order',
                      )
                    }
                  >
                    {pending.askedTwice
                      ? `Yes, I confirm ${rupees(pending.total)}`
                      : `Yes, order for ${rupees(pending.total)}`}
                  </button>
                  <button
                    type="button"
                    className="button-quiet"
                    onClick={() => say('No, please do not order this.')}
                  >
                    No
                  </button>
                </div>
              )}
              {error && (
                <div role="alert" className="card flex flex-wrap items-center gap-3 p-4">
                  <p className="flex-1">{chatError(error)}</p>
                  {!isChatLimit(error) && (
                    <button type="button" className="button-quiet" onClick={retry}>
                      Try again
                    </button>
                  )}
                </div>
              )}
              <div ref={end} />
            </div>
          )}
        </div>

        <details className="card mb-3 px-4 py-3 lg:hidden">
          <summary className="font-semibold">
            Your cart: {count === 0 ? 'empty' : `${count} for ${rupees(cart?.total ?? 0)}`}
          </summary>
          <div className="mt-3 max-h-64 overflow-y-auto">{panel}</div>
        </details>
        <Composer busy={busy} onSend={say} onStop={() => void stop()} />
      </main>

      <aside className="hidden min-h-0 overflow-y-auto pb-6 lg:block" aria-label="Your cart">
        <div className="card p-5">
          <h2 className="mb-3 text-lg font-bold">Your cart</h2>
          {panel}
        </div>
      </aside>
    </div>
  );
}

function Thinking() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 12_000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div role="status" className="flex items-center gap-1.5 text-sm text-quiet">
      <span className="thinking-dot" />
      <span className="thinking-dot [animation-delay:120ms]" />
      <span className="thinking-dot [animation-delay:240ms]" />
      <span className="ml-2">
        {slow ? 'Still working. The language model is busy right now.' : 'Genie is working'}
      </span>
    </div>
  );
}
