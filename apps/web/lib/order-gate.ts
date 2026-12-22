import { isToolError, toolCalls, type GenieMessage, type Preview } from './types';

/** A preview that the next "yes" may turn into an order. */
export interface PendingOrder {
  confirmationId: string;
  total: number;
  /** True once the user was asked a second time about a total above ₹2,000. */
  askedTwice: boolean;
}

/** What is pending after one reply, given what was pending before it. */
function afterReply(message: GenieMessage, before: PendingOrder | null): PendingOrder | null {
  let pending: PendingOrder | null = null;
  for (const { name, output } of toolCalls(message)) {
    if (output === undefined) continue;
    if (name === 'preview_order' && !isToolError(output)) {
      const { confirmation_id, total } = output as Preview;
      pending = { confirmationId: confirmation_id, total, askedTwice: false };
    } else if (name === 'add_to_cart' && !isToolError(output)) {
      pending = null;
    } else if (name === 'place_order') {
      const askAgain =
        isToolError(output) && output.error.code === 'HIGH_VALUE_NEEDS_USER_CONFIRMATION';
      pending = askAgain && before ? { ...before, askedTwice: true } : null;
    }
  }
  return pending;
}

/**
 * Finds the order the user is being asked about right now. It counts only if the latest
 * reply showed the preview, or asked again about its high total. Any older preview, or
 * a cart change after it, needs a new preview first.
 */
export function findPendingOrder(messages: GenieMessage[]): PendingOrder | null {
  return messages
    .filter((message) => message.role === 'assistant')
    .reduce<PendingOrder | null>((before, message) => afterReply(message, before), null);
}

const YES =
  /(?:^| )(?:yes|yess+|yeah|yep|yup|ya|sure|ok|okay|confirm|confirmed|proceed|go ahead|do it|haan|haa|han|haanji|jee|ji|kar do|kardo|kar dijiye|place (?:it|this|order|the order|my order)|order (?:it|this|now|kar|karo|kardo)|(?:theek|thik|thike|sahi) hai?|bilkul|pakka|chalega|mangao|(?:mangwa|bhej|laga) d[oe]|mangwa lo|हाँ|हां|जी|ठीक|बिल्कुल|कर (?:दो|दीजिए))(?= |$)/u;

/** Every word must be one of these, so "yes but make it two" is not a yes. */
const HARMLESS = new Set(
  `yes yeah yep yup ya sure ok okay confirm confirmed proceed go ahead do it haan haa han haanji jee ji kar kardo karo
  dijiye place this order the my now theek thik thike hai he please pls i and to thanks thank you bhai bhaiya
  high amount total value for me de dena dedo bilkul pakka chalega sahi mangao mangwa bhej laga lo everything looks good great perfect fine that is
  हाँ हां जी ठीक है कर दो दीजिए बिल्कुल ऑर्डर`.split(/\s+/),
);

/** "Do" is also the Hindi word for two: "haan, do kar do" changes the order. "Kar do" is fine. */
const TWO =
  /(?<=^| )(?:(?<!(?:^| )(?:kar|de|mangwa|bhej|laga) )do(?! (?:it|that|place)(?: |$))|(?<!(?:^| )(?:कर|दे) )दो)(?= |$)/u;

/**
 * True only for a message that is a yes and nothing else. This is plain code on purpose:
 * a language model never decides whether the user agreed to pay.
 */
export function isYes(message: string, total: number): boolean {
  if (message.includes('?')) return false;
  const text = message
    .normalize('NFC')
    .toLowerCase()
    .replace(/(?:₹|rs\.?|inr)\s*([\d,]+)/g, (amount, digits: string) =>
      Number(digits.replaceAll(',', '')) === total ? ' ' : amount,
    )
    .replace(/👍|✅|👌/gu, ' yes ')
    .replace(/[^\p{L}\p{M}\p{N}₹]+/gu, ' ')
    .trim();
  if (text === '' || !text.split(' ').every((word) => HARMLESS.has(word) || /^yess+$/.test(word))) {
    return false;
  }
  if (TWO.test(text.replace(/ please do$/, ''))) return false;
  // "Ok, thanks" can also mean goodbye.
  return YES.test(text) && !/^(?:ok|okay|sure) thank(?:s| you)$/.test(text);
}
