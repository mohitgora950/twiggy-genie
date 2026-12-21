/** Words that say an order went through, in English, Hinglish and Hindi. */
const CLAIMS = [
  /\border(?:s)?\b.{0,80}?\b(?:is|are|was|were|has been|have been)\b(?: \w+){0,3} (?:placed|confirmed|booked|submitted|accepted)\b/,
  /\border (?:successfully |now )?(?:placed|confirmed|booked|submitted|complete)\b/,
  /\b(?:i|we|genie)(?:['’]ve| have| has)?(?: \w+ly| just| now| also| gone ahead and)* (?:placed|ordered)\b/,
  /\b(?:i|we|genie)(?:['’]ve| have| has)?(?: \w+ly| just| now| also)* (?:confirmed|booked|submitted|completed)\b.{0,40}\border\b/,
  /\bsuccessfully (?:placed|ordered)\b/,
  /\b(?:it|order|food|meal)(?:['’]s| is| are)(?: \w+){0,2} (?:on (?:its|the) way|out for delivery|being (?:prepared|cooked|made))\b/,
  /\border\b.{0,40}\b(?:ho ga?ya|hogaya|ho chuk[ai]|kar di?ya|kardi?ya|de di?ya|laga di?ya)\b/,
  /ऑर्डर.{0,40}(?:हो गया|हो चुका|कर दिया|दे दिया|लगा दिया)/u,
];

/** Before or inside the claim, these turn it into something else: "once you agree, it is placed". */
const NOT_A_CLAIM =
  /n['’]t\b|\b(?:not|never|no order|nothing|once|when|after|before|until|if|unless|as soon as|to be|nahi|nahin|nhi|jab|agar|jaise)\b|नहीं|जब|अगर|^\W*(?:shall|should|would|do|did|is|are|was|has|have (?:i|we|you)|can|may|could|want|kya)\b|^\W*क्या/u;
/** The same, directly after it: "it is placed once you agree". */
const ONLY_LATER =
  /^\W*(?:only )?(?:once|when|if|after you|as soon as|until|nahi|nahin|nhi)\b|^\W*नहीं/u;

/** Says that an order was placed, whether or not that is true. */
export function claimsOrder(sentence: string): boolean {
  const text = sentence.normalize('NFC').toLowerCase().replace(/[*_`]/g, '').replace(/\s+/g, ' ');
  return CLAIMS.some((claim) => {
    const match = claim.exec(text);
    if (!match) return false;
    const end = match.index + match[0].length;
    return !NOT_A_CLAIM.test(text.slice(0, end)) && !ONLY_LATER.test(text.slice(end));
  });
}

/** A sentence is over at a new line, or at a full stop with a space after it. */
const SENTENCE = /^[^]*?(?:\n+|[.!?।]+["”’)*_]*\s+)/u;

/**
 * Lets a reply through sentence by sentence, as it arrives, and drops every sentence that
 * claims an order there is no proof of. The user never sees such a sentence, not even briefly.
 */
export function claimFilter(isTrue: () => boolean) {
  let held = '';
  let dropped = false;
  function check(sentence: string): string {
    if (isTrue() || !claimsOrder(sentence)) return sentence;
    dropped = true;
    return '';
  }
  return {
    /** Takes the next piece of the reply, and returns what may be shown now. */
    push(text: string): string {
      held += text;
      let shown = '';
      for (let match = SENTENCE.exec(held); match; match = SENTENCE.exec(held)) {
        held = held.slice(match[0].length);
        shown += check(match[0]);
      }
      return shown;
    },
    /** The rest, once the reply is over. */
    end(): string {
      const rest = check(held);
      held = '';
      return rest;
    },
    dropped: () => dropped,
  };
}
