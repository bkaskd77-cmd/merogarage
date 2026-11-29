/** All user-facing text. Nepali first; every key must exist in both languages. */
export const ne = {
  app: { name: "मेरो ग्यारेज" },
  common: { continue: "अगाडि बढ्नुहोस्", loading: "लोड हुँदैछ…", signOut: "लगआउट", language: "भाषा", retry: "फेरि प्रयास गर्नुहोस्" },
  login: {
    title: "मोबाइल नम्बरबाट लगइन",
    phoneLabel: "मोबाइल नम्बर",
    phonePlaceholder: "९८XXXXXXXX",
    send: "कोड पठाउनुहोस्",
    hint: "तपाईंको मोबाइलमा ६ अंकको कोड SMS बाट आउँछ।",
  },
  verify: {
    title: "कोड हाल्नुहोस्",
    sentTo: "{{phone}} मा पठाइएको ६ अंकको कोड",
    codeLabel: "कोड",
    submit: "पुष्टि गर्नुहोस्",
    changeNumber: "नम्बर बदल्नुहोस्",
  },
  garage: {
    createTitle: "तपाईंको ग्यारेज",
    name: "ग्यारेजको नाम",
    phone: "ग्यारेजको फोन",
    municipality: "नगरपालिका / गाउँपालिका",
    ward: "वडा नं.",
    create: "ग्यारेज बनाउनुहोस्",
  },
  home: {
    welcome: "नमस्ते!",
    role: "तपाईंको भूमिका: {{role}}",
    nextSteps: "ग्राहक, गाडी र जब कार्ड छिट्टै यहाँ आउँछन्।",
  },
  roles: { owner: "सञ्चालक", manager: "म्यानेजर", mechanic: "मेकानिक", cashier: "क्यासियर" },
  errors: {
    "phone.required": "मोबाइल नम्बर हाल्नुहोस्।",
    "phone.invalid": "मोबाइल नम्बर मिलेन। ९८/९७/९६ बाट सुरु हुने १० अंक हाल्नुहोस्।",
    "code.invalid": "कोड मिलेन वा समय सकियो।",
    "name.invalid": "ग्यारेजको नाम २ देखि ८० अक्षरको हुनुपर्छ।",
    "ward.invalid": "वडा नं. १ देखि ४० सम्म हुनुपर्छ।",
    too_many_garages: "एउटा खाताबाट ३ भन्दा बढी ग्यारेज बनाउन मिल्दैन।",
    test_numbers_only: "यो परीक्षण संस्करण हो। टेस्ट नम्बरबाट मात्र लगइन गर्न मिल्छ।",
    rate_limited: "धेरै पटक प्रयास भयो। केही मिनेटपछि फेरि गर्नुहोस्।",
    network: "इन्टरनेट जडान छैन। फेरि प्रयास गर्नुहोस्।",
    generic: "केही गडबड भयो। फेरि प्रयास गर्नुहोस्।",
    notConfigured: "सेटअप बाँकी छ: Supabase को URL र key राख्नुहोस् (.env.local)।",
  },
} as const;

type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const en: Shape<typeof ne> = {
  app: { name: "MeroGarage" },
  common: { continue: "Continue", loading: "Loading…", signOut: "Sign out", language: "Language", retry: "Try again" },
  login: {
    title: "Sign in with your mobile number",
    phoneLabel: "Mobile number",
    phonePlaceholder: "98XXXXXXXX",
    send: "Send code",
    hint: "You'll get a 6-digit code by SMS.",
  },
  verify: {
    title: "Enter the code",
    sentTo: "6-digit code sent to {{phone}}",
    codeLabel: "Code",
    submit: "Confirm",
    changeNumber: "Change number",
  },
  garage: {
    createTitle: "Your garage",
    name: "Garage name",
    phone: "Garage phone",
    municipality: "Municipality",
    ward: "Ward no.",
    create: "Create garage",
  },
  home: {
    welcome: "Namaste!",
    role: "Your role: {{role}}",
    nextSteps: "Customers, vehicles and job cards are coming here next.",
  },
  roles: { owner: "Owner", manager: "Manager", mechanic: "Mechanic", cashier: "Cashier" },
  errors: {
    "phone.required": "Enter your mobile number.",
    "phone.invalid": "That mobile number doesn't look right. Use 10 digits starting with 98/97/96.",
    "code.invalid": "Wrong or expired code.",
    "name.invalid": "Garage name must be 2–80 characters.",
    "ward.invalid": "Ward must be 1–40.",
    too_many_garages: "One account can create at most 3 garages.",
    test_numbers_only: "This is a test version. Only test numbers can sign in.",
    rate_limited: "Too many attempts. Try again in a few minutes.",
    network: "No internet connection. Try again.",
    generic: "Something went wrong. Please try again.",
    notConfigured: "Setup pending: add the Supabase URL and key (.env.local).",
  },
};
