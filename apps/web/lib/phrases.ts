import type { Language } from './language';

/** The sentences that our own code writes, in the user's language. Amounts come formatted. */
interface Phrases {
  preview: (restaurant: string, dishes: string) => string;
  placed: (restaurant: string, dishes: string, total: string, minutes: number) => string;
  total: (total: string, food: string, delivery: string, tax: string) => string;
  address: (address: string, minutes: number | null) => string;
  overBudget: (budget: string) => string;
  mayBeClosed: (restaurant: string, hours: string) => string;
  untracked: (allergen: string) => string;
  shallI: string;
  highAmount: (total: string) => string;
  /** In place of a sentence that claimed an order there is no proof of. */
  nothingOrdered: string;
  nothingFits: string;
  offer: (dish: string, restaurant: string, price: string) => string;
  safeDishes: (offers: string) => string;
}

export const PHRASES: Record<Language, Phrases> = {
  english: {
    preview: (restaurant, dishes) => `Your order from ${restaurant}: ${dishes}.`,
    placed: (restaurant, dishes, total, minutes) =>
      `Your order from ${restaurant} is placed: ${dishes}. The total is ${total}, and it should arrive in about ${minutes} minutes.`,
    total: (total, food, delivery, tax) =>
      `The total is ${total}: food ${food}, delivery ${delivery} and tax ${tax}.`,
    address: (address, minutes) =>
      `It goes to ${address}${minutes === null ? '' : ` in about ${minutes} minutes`}.`,
    overBudget: (budget) => `This is above your budget of ${budget}.`,
    mayBeClosed: (restaurant, hours) => `${restaurant} may be closed now. Its hours are ${hours}.`,
    untracked: (allergen) =>
      `Our menus do not list ${allergen}, so I cannot check for it. Please ask the restaurant.`,
    shallI: 'Shall I place this order?',
    highAmount: (total) => `${total} is a high amount. Are you sure you want to place this order?`,
    nothingOrdered:
      'Nothing has been ordered yet. I can only order after I show you the final price and you say yes.',
    nothingFits: 'I found nothing that fits exactly.',
    offer: (dish, restaurant, price) => `${dish} from ${restaurant} for ${price}`,
    safeDishes: (offers) => `These are safe for you: ${offers}. Would you like one of them?`,
  },
  hinglish: {
    preview: (restaurant, dishes) => `${restaurant} se aapka order: ${dishes}.`,
    placed: (restaurant, dishes, total, minutes) =>
      `${restaurant} se aapka order ho gaya: ${dishes}. Total ${total} hai, aur yeh lagbhag ${minutes} minute mein aayega.`,
    total: (total, food, delivery, tax) =>
      `Total ${total} hai: khana ${food}, delivery ${delivery} aur tax ${tax}.`,
    address: (address, minutes) =>
      `Yeh ${address} par aayega${minutes === null ? '' : `, lagbhag ${minutes} minute mein`}.`,
    overBudget: (budget) => `Yeh aapke ${budget} ke budget se zyada hai.`,
    mayBeClosed: (restaurant, hours) =>
      `${restaurant} abhi band ho sakta hai. Iska time ${hours} hai.`,
    untracked: (allergen) =>
      `Hamare menu mein ${allergen} ki jaankari nahi hoti, isliye yeh check nahi ho sakta. Please restaurant se pooch lein.`,
    shallI: 'Kya main yeh order kar doon?',
    highAmount: (total) => `${total} bada amount hai. Kya yeh order pakka karna hai?`,
    nothingOrdered:
      'Abhi tak kuch order nahi hua hai. Order tabhi hoga jab aap final price dekhkar haan kahenge.',
    nothingFits: 'Bilkul waisa kuch nahi mila.',
    offer: (dish, restaurant, price) => `${restaurant} se ${dish} (${price})`,
    safeDishes: (offers) => `Yeh aapke liye safe hain: ${offers}. Inmein se kuch chalega?`,
  },
  hindi: {
    preview: (restaurant, dishes) => `${restaurant} से आपका ऑर्डर: ${dishes}।`,
    placed: (restaurant, dishes, total, minutes) =>
      `${restaurant} से आपका ऑर्डर हो गया: ${dishes}। कुल ${total} है, और यह लगभग ${minutes} मिनट में आएगा।`,
    total: (total, food, delivery, tax) =>
      `कुल ${total} है: खाना ${food}, डिलीवरी ${delivery} और टैक्स ${tax}।`,
    address: (address, minutes) =>
      `यह ${address} पर आएगा${minutes === null ? '' : `, लगभग ${minutes} मिनट में`}।`,
    overBudget: (budget) => `यह आपके ${budget} के बजट से ज़्यादा है।`,
    mayBeClosed: (restaurant, hours) => `${restaurant} अभी बंद हो सकता है। इसका समय ${hours} है।`,
    untracked: (allergen) =>
      `हमारे मेनू में ${allergen} की जानकारी नहीं होती, इसलिए यह जाँचा नहीं जा सकता। कृपया रेस्टोरेंट से पूछ लें।`,
    shallI: 'क्या मैं यह ऑर्डर कर दूँ?',
    highAmount: (total) => `${total} बड़ी रकम है। क्या यह ऑर्डर पक्का करना है?`,
    nothingOrdered: 'अभी तक कुछ ऑर्डर नहीं हुआ है। ऑर्डर तभी होगा जब आप अंतिम कीमत देखकर हाँ कहेंगे।',
    nothingFits: 'बिल्कुल वैसा कुछ नहीं मिला।',
    offer: (dish, restaurant, price) => `${restaurant} से ${dish} (${price})`,
    safeDishes: (offers) => `ये आपके लिए सुरक्षित हैं: ${offers}। इनमें से कुछ चलेगा?`,
  },
};
