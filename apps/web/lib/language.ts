export type Language = 'english' | 'hinglish' | 'hindi';

/** Hindi words in Latin letters that are neither English words nor names of dishes. */
const HINGLISH = new Set(
  `mujhe muje mujhko mera meri mere hum humein hume hamara hamare aap aapka aapke aapki aapko aapne
  tum tumhe tumko bhai bhaiya yaar
  kuch kuchh khana khaana khane khilao khilaao khila khaunga khaungi chahiye chahie chaiye chahta chahti
  hai hain hoon hoga hua gaya gayi raha rahi karo kardo karna karke kar krdo dedo dijiye dena
  mangwao mangwa mangao mangana bhejo bhej lao dikhao batao bolo chalo chalega chalegi rehne ruko
  haan haanji haa nahi nahin nhi bilkul pakka sahi theek thik accha acha achha zaroor
  kya kyun kaise kaisa kitna kitne kitni kahan kab kaun kaunsa konsa agar lekin
  aur wala wali wale waala wahi yeh ye woh wo iska uska isme isko
  teekha tikha teekhi tikhi meetha mitha meethi halka thoda thodi zyada jyada kam bahut bohot sasta sasti
  mehnga garam thanda jaldi abhi baad phir dobara bas sirf sab koi
  bhook bhukh bhooka lagi doodh chawal anda murgh machli jhinga bina ke ka ki ko se mein liye andar`.split(
    /\s+/,
  ),
);

/** Texts of our own buttons. They are English in every chat, so they say nothing. */
const BUTTONS =
  /^(?:Yes, place the order|Yes, I confirm ₹[\d,]+|No, please do not order this\.|Please continue\.|My usual from .+, please)$/;

/** Undefined when the message is too short to tell, such as "ok" or "2". */
function readLanguage(message: string): Language | undefined {
  if (/\p{Script=Devanagari}/u.test(message)) return 'hindi';
  if (BUTTONS.test(message.trim())) return undefined;
  const words = message.toLowerCase().match(/\p{L}+/gu) ?? [];
  const hindi = words.filter((word) => HINGLISH.has(word)).length;
  // One word is enough in a short message. "Paneer ke saath" in a long English one is not.
  if (hindi > 0 && hindi * 5 >= words.length) return 'hinglish';
  return words.length > 2 ? 'english' : undefined;
}

/**
 * The language to answer in. It takes the user's messages, oldest first. A short "yes" or a
 * button keeps the language of the message before it.
 */
export function languageOf(messages: string[]): Language {
  for (const message of [...messages].reverse()) {
    const language = readLanguage(message);
    if (language) return language;
  }
  return 'english';
}
