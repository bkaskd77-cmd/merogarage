/** Text on the vehicle owner's link page. Nepali first; every key exists in both languages. Never "Tax Invoice" (rule 5). */
export const ne = {
  title: "इस्टिमेट र गाडीको अवस्था",
  hello: "नमस्ते {name} जी,",
  intro: "{garage} बाट तपाईंको गाडीको जानकारी:",
  job: "काम नं. {n}",
  call: "ग्यारेजलाई फोन गर्नुहोस्",
  status: "अवस्था",
  statuses: { received: "आएको", working: "काम हुँदै", waiting_parts: "पार्ट्स कुर्दै", ready: "तयार छ, लिन आउनुहोस्", delivered: "दिइसकियो", cancelled: "रद्द" },
  timeline: "के भयो",
  events: { approval: "इस्टिमेट स्वीकृत", call_request: "फोन गर्न अनुरोध" },
  complaint: "समस्या",
  estimate: "इस्टिमेट",
  kinds: { labour: "ज्याला", part: "पार्ट्स", other: "अन्य" },
  subtotal: "जम्मा",
  discount: "छुट",
  total: "कुल",
  preparing: "ग्यारेजले इस्टिमेट तयार गर्दैछ। केही बेरपछि यो पेज फेरि खोल्नुहोस्।",
  approve: "स्वीकृत गर्छु",
  pleaseCall: "मलाई फोन गर्नुहोस्",
  approved: "✓ तपाईंले यो इस्टिमेट स्वीकृत गर्नुभयो ({when})।",
  changed: "तपाईंको स्वीकृतिपछि इस्टिमेट बदलियो। कृपया हेरेर फेरि स्वीकृत गर्नुहोस्।",
  callRequested: "ग्यारेजलाई तपाईंलाई फोन गर्न भनिएको छ ({when})।",
  delivered: "गाडी दिइसकियो ({when})। धन्यवाद!",
  doneApproved: "धन्यवाद! ग्यारेजलाई तपाईंको स्वीकृति पुग्यो।",
  doneCall: "ग्यारेजलाई तपाईंलाई फोन गर्न भनियो।",
  doneChanged: "इस्टिमेट भर्खरै बदलियो। कृपया फेरि हेर्नुहोस्।",
  doneError: "केही गडबड भयो। कृपया ग्यारेजलाई फोन गर्नुहोस्।",
  notFoundTitle: "लिंक चलेन",
  notFound: "यो लिंक बन्द भइसक्यो वा मिलेन। कृपया ग्यारेजलाई सम्पर्क गर्नुहोस्।",
  switchLang: "English",
  today: "आज {time}",
  yesterday: "हिजो {time}",
  tomorrow: "भोलि {time}",
  daysAgo: "{n} दिन अघि",
  inDays: "{n} दिनपछि",
  readyBy: "दिने समय: {when}",
  footer: "मेरो ग्यारेज",
} as const;

type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const en: Shape<typeof ne> = {
  title: "Estimate and vehicle status",
  hello: "Namaste {name} ji,",
  intro: "Your vehicle at {garage}:",
  job: "Job no. {n}",
  call: "Call the garage",
  status: "Status",
  statuses: { received: "Received", working: "Being worked on", waiting_parts: "Waiting for parts", ready: "Ready, please collect", delivered: "Delivered", cancelled: "Cancelled" },
  timeline: "What happened",
  events: { approval: "Estimate approved", call_request: "Asked for a call" },
  complaint: "Problem",
  estimate: "Estimate",
  kinds: { labour: "Labour", part: "Part", other: "Other" },
  subtotal: "Subtotal",
  discount: "Discount",
  total: "Total",
  preparing: "The garage is preparing the estimate. Please open this page again a little later.",
  approve: "I approve",
  pleaseCall: "Please call me",
  approved: "✓ You approved this estimate ({when}).",
  changed: "The estimate changed after your approval. Please check it and approve again.",
  callRequested: "The garage has been asked to call you ({when}).",
  delivered: "Vehicle delivered ({when}). Thank you!",
  doneApproved: "Thank you! The garage has your approval.",
  doneCall: "The garage has been asked to call you.",
  doneChanged: "The estimate changed just now. Please check it again.",
  doneError: "Something went wrong. Please call the garage.",
  notFoundTitle: "Link not working",
  notFound: "This link has been closed or is not valid. Please contact the garage.",
  switchLang: "नेपाली",
  today: "Today {time}",
  yesterday: "Yesterday {time}",
  tomorrow: "Tomorrow {time}",
  daysAgo: "{n} days ago",
  inDays: "in {n} days",
  readyBy: "Ready by: {when}",
  footer: "MeroGarage",
};

export type Lang = "ne" | "en";
export type Strings = Shape<typeof ne>;
export const strings = (lang: Lang): Strings => (lang === "en" ? en : ne);

/** "{name}" placeholders. Values must already be escaped if they come from users. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ""));
}
