// Hindi and Hinglish copy -- DRAFT, NOT YET REVIEWED BY A NATIVE SPEAKER.
//
// Same rule the complaint template already follows (packages/referee/rules/in.json's
// complaint.hi): a machine-written translation is a draft, not something to ship as
// final. English is the referee's own, already-tested wording and is never
// regenerated here -- it passes straight through. Hindi and Hinglish are written out
// below so the UI, the layout and the toggle can all be built and exercised now;
// `translationsReviewStatus` records plainly that they haven't been checked by a
// fluent speaker yet, and the UI surfaces that same sentence next to the language
// toggle whenever a non-English locale is showing (CHHUTTI_SPEC.md v1.5, Task 8).
//
// Localizing `because`/`missing`/`askWhom` is reconstruction, not string lookup: each
// one is assembled from the English original's underlying facts (ruleId, which side,
// the clock) via the BECAUSE_BUILDERS below -- never a word-for-word retranslation of
// the English sentence, since that's an easy way to silently drift from what the
// referee actually decided. decideTurn's own `ruleId` field (referee.mjs) exists
// specifically so this file doesn't have to re-derive which rule fired.

export const LOCALES = ["en", "hi", "hi-Latn"];

export const LOCALE_LABELS = {
  en: "English",
  hi: "हिंदी",
  "hi-Latn": "Hinglish",
};

export const translationsReviewStatus =
  "Hindi and Hinglish text in this file is machine-written and has not yet been checked by a native Hindi speaker. Treat it as a draft, the same way the complaint template's Hindi text is marked (packages/referee/rules/in.json).";

const SIDE_NAMES = {
  en: { hospital: "hospital", insurer: "insurer", family: "family" },
  hi: { hospital: "हॉस्पिटल", insurer: "इंश्योरेंस कंपनी", family: "परिवार" },
  "hi-Latn": { hospital: "hospital", insurer: "insurance company", family: "family" },
};

const CLOCK_NAMES = {
  en: {
    "pre-authorisation": "The one-hour pre-authorisation clock",
    discharge: "The three-hour discharge clock",
  },
  hi: {
    "pre-authorisation": "एक घंटे की प्री-ऑथराइज़ेशन घड़ी",
    discharge: "तीन घंटे की डिस्चार्ज घड़ी",
  },
  "hi-Latn": {
    "pre-authorisation": "Ek ghante wali pre-authorisation clock",
    discharge: "Teen ghante wali discharge clock",
  },
};

export const UI_STRINGS = {
  en: {
    pageTagline: "Who's holding up the discharge, and why — your family's own agent, asking both sides.",
    sampleCasePickerLabel: "Try a sample case",
    sampleCaseButton: "Show this case",
    sampleCaseLoading: (claimNo) => `Loading ${claimNo}...`,
    liveButton: "Ask both desks live",
    liveLoading: "Asking both desks...",
    liveAnswered: "Both desks answered live, from their own websites.",
    assistantHeading: "Ask Chhutti",
    draftNotice: translationsReviewStatus,
    timelineClaimPrefix: "Claim",
    timelineSampleNote: "Sample case. Times are set relative to now.",
    timelineSourcesSummary: "Sources — who said what, and when",
    timelineMissingLabel: "What's missing: ",
    timelineAskLabel: "Ask: ",
    timelineAskedAt: (time) => `Asked at ${time}`,
    sourceNoAnswer: "This desk did not answer.",
    hospitalDeskName: "Shanti Hospital desk",
    insurerDeskName: "BharatInsure desk",
    fieldNotYet: "not yet",
    waitingForNone: "nothing",
    waitingForHospitalDocument: "a document from the hospital",
    waitingForInsurerResponse: "a response from the insurer",
    waitingForFamilyDocument: "a document from the family",
    hospitalFieldLabels: {
      stage: "Stage",
      preauth_requested_at: "Pre-authorisation requested",
      discharge_request_sent_at: "Discharge request sent",
      released_at: "Patient released",
      waiting_for: "Waiting on",
    },
    insurerFieldLabels: {
      preauth_decided_at: "Pre-authorisation decided",
      discharge_request_received_at: "Discharge request received",
      discharge_authorized_at: "Discharge authorised",
      waiting_for: "Waiting on",
    },
    headlines: {
      hospital: "It's the hospital's turn.",
      insurer: "It's the insurer's turn.",
      family: "It's the family's turn.",
      nobody: "This claim is cleared. Nobody needs to act.",
      unclear: "It isn't clear whose turn it is.",
      declined: "You chose not to contact the desks.",
    },
    minutes: (n) => `${n} minute${n === 1 ? "" : "s"}`,
    hoursMinutes: (h, m) => (m ? `${h}h ${m}m` : `${h}h`),
    clockNotStarted: (name) => `${name} has not started yet.`,
    clockBreached: (name, duration) => `${name} ran out ${duration} ago.`,
    clockRunning: (name, duration) => `${name} has ${duration} left.`,
    complaintHeading: "Complaint draft",
    complaintCopyButton: "Copy",
    complaintCopiedStatus: "Copied.",
  },
  hi: {
    pageTagline: "डिस्चार्ज में देरी किसकी वजह से है, और क्यों — यह परिवार का अपना एजेंट है, जो दोनों तरफ़ से पूछता है।",
    sampleCasePickerLabel: "एक सैंपल केस आज़माएँ",
    sampleCaseButton: "यह केस दिखाएँ",
    sampleCaseLoading: (claimNo) => `${claimNo} लोड हो रहा है...`,
    liveButton: "दोनों डेस्क से लाइव पूछें",
    liveLoading: "दोनों डेस्क से पूछा जा रहा है...",
    liveAnswered: "दोनों डेस्क ने अपनी-अपनी वेबसाइट से लाइव जवाब दिया।",
    assistantHeading: "Chhutti से पूछें",
    draftNotice: "हिंदी और Hinglish का यह टेक्स्ट मशीन से लिखा गया है और अभी तक किसी हिंदी भाषी व्यक्ति ने इसकी समीक्षा नहीं की है। इसे फ़िलहाल एक ड्राफ़्ट ही समझें।",
    timelineClaimPrefix: "क्लेम",
    timelineSampleNote: "सैंपल केस है। समय अभी के हिसाब से दिखाया गया है।",
    timelineSourcesSummary: "स्रोत — किसने क्या कहा, और कब",
    timelineMissingLabel: "क्या कमी है: ",
    timelineAskLabel: "किससे पूछें: ",
    timelineAskedAt: (time) => `${time} को पूछा गया`,
    sourceNoAnswer: "इस डेस्क ने जवाब नहीं दिया।",
    hospitalDeskName: "शांति हॉस्पिटल डेस्क",
    insurerDeskName: "भारत इंश्योर डेस्क",
    fieldNotYet: "अभी नहीं",
    waitingForNone: "कुछ नहीं",
    waitingForHospitalDocument: "हॉस्पिटल से एक दस्तावेज़",
    waitingForInsurerResponse: "इंश्योरेंस कंपनी से जवाब",
    waitingForFamilyDocument: "परिवार से एक दस्तावेज़",
    hospitalFieldLabels: {
      stage: "स्टेज",
      preauth_requested_at: "प्री-ऑथराइज़ेशन कब माँगा गया",
      discharge_request_sent_at: "डिस्चार्ज रिक्वेस्ट कब भेजी गई",
      released_at: "मरीज़ को कब छुट्टी मिली",
      waiting_for: "किस चीज़ का इंतज़ार है",
    },
    insurerFieldLabels: {
      preauth_decided_at: "प्री-ऑथराइज़ेशन कब तय हुआ",
      discharge_request_received_at: "डिस्चार्ज रिक्वेस्ट कब मिली",
      discharge_authorized_at: "डिस्चार्ज कब मंज़ूर हुआ",
      waiting_for: "किस चीज़ का इंतज़ार है",
    },
    headlines: {
      hospital: "अभी हॉस्पिटल की बारी है।",
      insurer: "अभी इंश्योरेंस कंपनी की बारी है।",
      family: "अभी परिवार की बारी है।",
      nobody: "यह क्लेम पूरी तरह क्लियर हो चुका है। अब किसी को कुछ करने की ज़रूरत नहीं।",
      unclear: "यह साफ़ नहीं है कि अभी किसकी बारी है।",
      declined: "आपने डेस्क से संपर्क न करने का विकल्प चुना।",
    },
    minutes: (n) => `${n} मिनट`,
    hoursMinutes: (h, m) => (m ? `${h} घंटे ${m} मिनट` : `${h} घंटे`),
    clockNotStarted: (name) => `${name} अभी शुरू नहीं हुई है।`,
    clockBreached: (name, duration) => `${name} की तय समय-सीमा ${duration} पहले ख़त्म हो चुकी है।`,
    clockRunning: (name, duration) => `${name} में अभी ${duration} बाकी हैं।`,
    complaintHeading: "शिकायत का ड्राफ़्ट",
    complaintCopyButton: "कॉपी करें",
    complaintCopiedStatus: "कॉपी हो गया।",
  },
  "hi-Latn": {
    pageTagline: "Discharge mein deri kiski wajah se hai, aur kyun — yeh family ka apna agent hai, jo dono taraf se poochta hai.",
    sampleCasePickerLabel: "Ek sample case try karein",
    sampleCaseButton: "Yeh case dikhaein",
    sampleCaseLoading: (claimNo) => `${claimNo} load ho raha hai...`,
    liveButton: "Dono desks se live poochhein",
    liveLoading: "Dono desks se poochha ja raha hai...",
    liveAnswered: "Dono desks ne apni-apni website se live jawab diya.",
    assistantHeading: "Chhutti se poochein",
    draftNotice: "Hindi aur Hinglish ka yeh text machine se likha gaya hai aur abhi tak kisi Hindi bolne wale ne iski review nahi ki hai. Ise filhaal ek draft hi samjhein.",
    timelineClaimPrefix: "Claim",
    timelineSampleNote: "Yeh sample case hai. Times abhi ke hisaab se dikhaye gaye hain.",
    timelineSourcesSummary: "Sources — kisne kya kaha, aur kab",
    timelineMissingLabel: "Kya kami hai: ",
    timelineAskLabel: "Kisse poochein: ",
    timelineAskedAt: (time) => `${time} ko poocha gaya`,
    sourceNoAnswer: "Is desk ne jawab nahi diya.",
    hospitalDeskName: "Shanti Hospital desk",
    insurerDeskName: "BharatInsure desk",
    fieldNotYet: "abhi nahi",
    waitingForNone: "kuch nahi",
    waitingForHospitalDocument: "hospital se ek document",
    waitingForInsurerResponse: "insurance company se jawab",
    waitingForFamilyDocument: "family se ek document",
    hospitalFieldLabels: {
      stage: "Stage",
      preauth_requested_at: "Pre-authorisation kab maanga gaya",
      discharge_request_sent_at: "Discharge request kab bheji gayi",
      released_at: "Patient ko kab discharge kiya gaya",
      waiting_for: "Kis cheez ka wait hai",
    },
    insurerFieldLabels: {
      preauth_decided_at: "Pre-authorisation kab decide hua",
      discharge_request_received_at: "Discharge request kab mili",
      discharge_authorized_at: "Discharge kab approve hua",
      waiting_for: "Kis cheez ka wait hai",
    },
    headlines: {
      hospital: "Abhi hospital ki baari hai.",
      insurer: "Abhi insurance company ki baari hai.",
      family: "Abhi family ki baari hai.",
      nobody: "Yeh claim pura clear ho chuka hai. Ab kisi ko kuch karne ki zaroorat nahi.",
      unclear: "Yeh clear nahi hai ki abhi kiski baari hai.",
      declined: "Aapne desks se contact na karne ka option choose kiya.",
    },
    minutes: (n) => `${n} minute`,
    hoursMinutes: (h, m) => (m ? `${h} ghante ${m} minute` : `${h} ghante`),
    clockNotStarted: (name) => `${name} abhi shuru nahi hua hai.`,
    clockBreached: (name, duration) => `${name} ka time limit ${duration} pehle khatam ho chuka hai.`,
    clockRunning: (name, duration) => `${name} mein abhi ${duration} baaki hain.`,
    complaintHeading: "Shikayat ka draft",
    complaintCopyButton: "Copy karein",
    complaintCopiedStatus: "Copy ho gaya.",
  },
};

/**
 * Format a millisecond duration as a locale-appropriate "N minutes" / "Hh Mm".
 */
export function formatDuration(locale, ms) {
  const strings = UI_STRINGS[locale];
  const minutes = Math.round(Math.abs(ms) / 60_000);
  if (minutes < 60) return strings.minutes(minutes);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return strings.hoursMinutes(hours, rest);
}

/**
 * The clock as one plain sentence, in the given locale -- never claims a state the
 * data doesn't support (e.g. never says a clock "does not pause": referee.mjs rule 6).
 */
export function clockSentence(locale, clock) {
  if (!clock) return null;
  const strings = UI_STRINGS[locale];
  const name = CLOCK_NAMES[locale][clock.name];
  if (clock.startedAt === null) return strings.clockNotStarted(name);
  const duration = formatDuration(locale, clock.msLeft);
  return clock.breached ? strings.clockBreached(name, duration) : strings.clockRunning(name, duration);
}

/**
 * Whether, among the two desks' sources, the hospital reported sending a discharge
 * request. Used only to pick the phrasing direction for ruleId "conflict" -- this
 * reads two already-public fields, it does not re-decide anything decideTurn didn't
 * already decide (its own rule 5 is what guarantees exactly one of these is set).
 */
// Matches referee.mjs's own RUNNING_NORMALLY_SENTENCE condition exactly (a clock that
// has started and not breached -- rules 2, 6 and 9's non-breached branch): a worried
// family reading an ordinary in-progress case is told plainly that nothing has gone
// wrong yet, in Hindi/Hinglish too, not only in the English decideTurn already states
// (plan Task 9 Step 3).
function runningNormally(clock) {
  return !!clock && clock.startedAt !== null && clock.startedAt !== undefined && !clock.breached;
}

function runningNormallySentence(locale) {
  return locale === "hi"
    ? "यह सामान्य है: घड़ी ठीक समय पर चल रही है, और अभी तक कुछ भी गलत नहीं हुआ है।"
    : "Yeh normal hai: clock theek samay par chal rahi hai, aur abhi tak kuch bhi galat nahi hua hai.";
}

function hospitalReportedSent(sources) {
  const hospitalSource = sources?.find((s) => s.who === "hospital");
  return !!hospitalSource?.said && hospitalSource.said.discharge_request_sent_at !== "";
}

const BECAUSE_BUILDERS = {
  silent(locale, ctx) {
    const strings = UI_STRINGS[locale];
    const names = SIDE_NAMES[locale];
    const both = ctx.hospitalSilent && ctx.insurerSilent;
    if (both) {
      return locale === "en"
        ? { because: ctx.because, missing: ctx.missing, askWhom: ctx.askWhom }
        : {
            because:
              locale === "hi"
                ? ["न तो हॉस्पिटल डेस्क और न ही इंश्योरेंस डेस्क ने इस क्लेम के बारे में जवाब दिया है।", "जब तक इनमें से कोई जवाब नहीं देता, हम यह नहीं बता सकते कि अभी किसकी बारी है।"]
                : ["Na hospital desk ne, na insurance desk ne is claim ke baare mein jawab diya hai.", "Jab tak inme se koi jawab nahi deta, hum yeh nahi bata sakte ki abhi kiski baari hai."],
            missing: locale === "hi" ? "कौन-सा डेस्क — हॉस्पिटल या इंश्योरेंस कंपनी — पहले जवाब देगा, यह साफ़ नहीं है।" : "Kaunsa desk — hospital ya insurance company — pehle jawab dega, yeh clear nahi hai.",
            askWhom: locale === "hi" ? "हॉस्पिटल और इंश्योरेंस कंपनी, दोनों से इस क्लेम का अपडेट माँगें।" : "Hospital aur insurance company, dono se is claim ka update maangein.",
          };
    }
    const side = ctx.hospitalSilent ? "hospital" : "insurer";
    if (locale === "en") return { because: ctx.because, missing: ctx.missing, askWhom: ctx.askWhom };
    const sideName = names[side];
    return {
      because:
        locale === "hi"
          ? [`${sideName} डेस्क ने इस क्लेम के बारे में जवाब नहीं दिया है।`, `जब तक ${sideName} डेस्क जवाब नहीं देता, हम यह नहीं बता सकते कि अभी किसकी बारी है।`]
          : [`${sideName} desk ne is claim ke baare mein jawab nahi diya hai.`, `Jab tak ${sideName} desk jawab nahi deta, hum yeh nahi bata sakte ki abhi kiski baari hai.`],
      missing: locale === "hi" ? `${sideName} डेस्क से जवाब चाहिए।` : `${sideName} desk se jawab chahiye.`,
      askWhom: locale === "hi" ? `${sideName} डेस्क से इस क्लेम का अपडेट माँगें।` : `${sideName} desk se is claim ka update maangein.`,
    };
  },

  admission_open(locale, ctx) {
    if (locale === "en") return null;
    const because =
      locale === "hi"
        ? ["हॉस्पिटल ने इस भर्ती के लिए प्री-ऑथराइज़ेशन माँगा है।", "इंश्योरेंस कंपनी ने अभी तक इस पर फ़ैसला नहीं लिया है, इसलिए अभी इंश्योरेंस कंपनी की बारी है।"]
        : ["Hospital ne is admission ke liye pre-authorisation maanga hai.", "Insurance company ne abhi tak isme decide nahi kiya hai, isliye abhi insurance company ki baari hai."];
    if (runningNormally(ctx.clock)) because.push(runningNormallySentence(locale));
    return { because, missing: null, askWhom: null };
  },

  cleared(locale) {
    if (locale === "en") return null;
    return {
      because:
        locale === "hi"
          ? ["इंश्योरेंस कंपनी ने डिस्चार्ज की मंज़ूरी दे दी है।", "हॉस्पिटल ने मरीज़ को छुट्टी दे दी है।", "यह क्लेम पूरी तरह क्लियर हो चुका है — अब किसी को कुछ करने की ज़रूरत नहीं।"]
          : ["Insurance company ne discharge approve kar diya hai.", "Hospital ne patient ko discharge kar diya hai.", "Yeh claim pura clear ho chuka hai — ab kisi ko kuch karne ki zaroorat nahi."],
      missing: null,
      askWhom: null,
    };
  },

  authorised_not_released(locale) {
    if (locale === "en") return null;
    return {
      because:
        locale === "hi"
          ? ["इंश्योरेंस कंपनी ने डिस्चार्ज की मंज़ूरी दे दी है।", "हॉस्पिटल ने अभी तक मरीज़ को छुट्टी नहीं दी है, इसलिए अभी हॉस्पिटल की बारी है।"]
          : ["Insurance company ne discharge approve kar diya hai.", "Hospital ne abhi tak patient ko discharge nahi kiya hai, isliye abhi hospital ki baari hai."],
      missing: null,
      askWhom: null,
    };
  },

  conflict(locale, ctx) {
    if (locale === "en") return null;
    const sentSet = hospitalReportedSent(ctx.sources);
    if (locale === "hi") {
      return sentSet
        ? {
            because: ["हॉस्पिटल का कहना है कि उसने डिस्चार्ज रिक्वेस्ट भेज दी है।", "इंश्योरेंस कंपनी का कहना है कि उसे यह रिक्वेस्ट नहीं मिली है।", "जब तक यह साफ़ नहीं होता, हम यह नहीं बता सकते कि अभी किसकी बारी है।"],
            missing: "क्या इंश्योरेंस कंपनी को वाक़ई वह डिस्चार्ज रिक्वेस्ट मिली, जो हॉस्पिटल का कहना है कि उसने भेजी थी।",
            askWhom: "इंश्योरेंस कंपनी से हॉस्पिटल की डिस्चार्ज रिक्वेस्ट चेक करने को कहें।",
          }
        : {
            because: ["इंश्योरेंस कंपनी का कहना है कि उसे डिस्चार्ज रिक्वेस्ट मिली है।", "हॉस्पिटल का कहना है कि उसने अभी तक कोई रिक्वेस्ट नहीं भेजी।", "जब तक यह साफ़ नहीं होता, हम यह नहीं बता सकते कि अभी किसकी बारी है।"],
            missing: "क्या हॉस्पिटल ने वाक़ई वह डिस्चार्ज रिक्वेस्ट भेजी, जो इंश्योरेंस कंपनी का कहना है कि उसे मिली।",
            askWhom: "हॉस्पिटल से पूछें कि क्या उसने डिस्चार्ज रिक्वेस्ट भेजी थी।",
          };
    }
    return sentSet
      ? {
          because: ["Hospital ka kehna hai ki usne discharge request bhej di hai.", "Insurance company ka kehna hai ki unhe yeh request nahi mili hai.", "Jab tak yeh clear nahi hota, hum yeh nahi bata sakte ki abhi kiski baari hai."],
          missing: "Kya insurance company ko waqai woh discharge request mili, jo hospital ka kehna hai ki usne bheji thi.",
          askWhom: "Insurance company se hospital ki discharge request check karne ko kahein.",
        }
      : {
          because: ["Insurance company ka kehna hai ki unhe discharge request mili hai.", "Hospital ka kehna hai ki usne abhi tak koi request nahi bheji.", "Jab tak yeh clear nahi hota, hum yeh nahi bata sakte ki abhi kiski baari hai."],
          missing: "Kya hospital ne waqai woh discharge request bheji, jo insurance company ka kehna hai ki unhe mili.",
          askWhom: "Hospital se poochein ki kya usne discharge request bheji thi.",
        };
  },

  waiting_hospital(locale, ctx) {
    if (locale === "en") return null;
    const started = ctx.clock?.startedAt !== null && ctx.clock?.startedAt !== undefined;
    const base =
      locale === "hi"
        ? ["इंश्योरेंस कंपनी हॉस्पिटल से एक दस्तावेज़ का इंतज़ार कर रही है।", "वह दस्तावेज़ देना अभी हॉस्पिटल की बारी है।"]
        : ["Insurance company hospital se ek document ka wait kar rahi hai.", "Woh document dena abhi hospital ki baari hai."];
    if (started) {
      const startedAt = formatTimeForBecause(locale, ctx.clock.startedAt);
      const endsAt = formatTimeForBecause(locale, ctx.clock.deadlineAt);
      base.push(
        locale === "hi"
          ? `तीन घंटे की डिस्चार्ज घड़ी तब शुरू हुई जब इंश्योरेंस कंपनी को रिक्वेस्ट मिली, यानी ${startedAt} को, और यह ${endsAt} को ख़त्म होगी।`
          : `Teen ghante wali discharge clock tab shuru hui jab insurance company ko request mili, yaani ${startedAt} ko, aur yeh ${endsAt} ko khatam hogi.`
      );
    }
    if (runningNormally(ctx.clock)) base.push(runningNormallySentence(locale));
    return { because: base, missing: null, askWhom: null };
  },

  waiting_family(locale) {
    if (locale === "en") return null;
    return {
      because:
        locale === "hi"
          ? ["इंश्योरेंस कंपनी परिवार से एक दस्तावेज़ का इंतज़ार कर रही है।", "वह दस्तावेज़ देना अभी परिवार की बारी है।"]
          : ["Insurance company family se ek document ka wait kar rahi hai.", "Woh document dena abhi family ki baari hai."],
      missing: null,
      askWhom: null,
    };
  },

  surprise(locale) {
    if (locale === "en") return null;
    return {
      because:
        locale === "hi"
          ? ["हॉस्पिटल ने अभी तक डिस्चार्ज रिक्वेस्ट नहीं भेजी है।", "इंश्योरेंस कंपनी को भी कुछ नहीं मिला है।", "डिस्चार्ज रिक्वेस्ट भेजना अभी हॉस्पिटल की बारी है।", "तीन घंटे की घड़ी अभी शुरू नहीं हुई है।"]
          : ["Hospital ne abhi tak discharge request nahi bheji hai.", "Insurance company ko bhi kuch nahi mila hai.", "Discharge request bhejna abhi hospital ki baari hai.", "Teen ghante ki clock abhi shuru nahi hui hai."],
      missing: null,
      askWhom: null,
    };
  },

  insurer_processing(locale, ctx) {
    if (locale === "en") return null;
    const breached = !!ctx.clock?.breached;
    const because =
      locale === "hi"
        ? breached
          ? ["इंश्योरेंस कंपनी को हॉस्पिटल की डिस्चार्ज रिक्वेस्ट मिल चुकी है।", "अभी इंश्योरेंस कंपनी की बारी है, और तीन घंटे की घड़ी पहले ही ख़त्म हो चुकी है।"]
          : ["इंश्योरेंस कंपनी को हॉस्पिटल की डिस्चार्ज रिक्वेस्ट मिल चुकी है।", "तीन घंटे की घड़ी ख़त्म होने से पहले जवाब देना अभी इंश्योरेंस कंपनी की बारी है।"]
        : breached
          ? ["Insurance company ko hospital ki discharge request mil chuki hai.", "Abhi insurance company ki baari hai, aur teen ghante ki clock pehle hi khatam ho chuki hai."]
          : ["Insurance company ko hospital ki discharge request mil chuki hai.", "Teen ghante ki clock khatam hone se pehle jawab dena abhi insurance company ki baari hai."];
    if (runningNormally(ctx.clock)) because.push(runningNormallySentence(locale));
    return { because, missing: null, askWhom: null };
  },

  fallback(locale) {
    if (locale === "en") return null;
    return {
      because:
        locale === "hi"
          ? ["रेफ़री के किसी भी नियम में यह क्लेम फ़िट नहीं बैठा।", "इस क्लेम को किसी इंसान को खुद देखना होगा।"]
          : ["Referee ke kisi bhi rule mein yeh claim fit nahi baitha.", "Is claim ko kisi insaan ko khud dekhna hoga."],
      missing: locale === "hi" ? "इस स्थिति के लिए कोई नियम मौजूद नहीं है।" : "Is situation ke liye koi rule maujood nahi hai.",
      askWhom: locale === "hi" ? "Chhutti टीम से रेफ़री के नियम बढ़ाने को कहें।" : "Chhutti team se referee ke rules badhane ko kahein.",
    };
  },
};

function formatTimeForBecause(locale, epochMs) {
  const date = new Date(epochMs);
  const localeTag = locale === "en" ? undefined : "hi-IN";
  return date.toLocaleString(localeTag, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Localize `because`/`missing`/`askWhom` for one computeTurn/decideTurn result.
 * English passes the referee's own fields straight through, unedited -- it is never
 * regenerated. Hindi and Hinglish are reconstructed by ruleId from `ctx`
 * (hospitalSilent, insurerSilent, sources, clock -- everything the builders above need).
 *
 * :param locale: One of LOCALES.
 * :param result: decideTurn's/computeTurn's return value.
 * :param ctx: {hospitalSilent, insurerSilent, sources} -- from computeTurn's result;
 *   pass {} for a result with no ruleId (declined/unreadable; see below).
 * :return: {because, missing, askWhom}.
 */
export function localizeBecause(locale, result, ctx = {}) {
  if (locale === "en" || !result.ruleId) {
    return { because: result.because, missing: result.missing, askWhom: result.askWhom };
  }
  const builder = BECAUSE_BUILDERS[result.ruleId];
  const localized = builder ? builder(locale, { ...result, ...ctx }) : null;
  return localized || { because: result.because, missing: result.missing, askWhom: result.askWhom };
}

// computeTurn's own two non-referee outcomes (declined, unreadable -- see
// sites/family/compute-turn.js) have no ruleId, so they are translated directly here
// instead of through BECAUSE_BUILDERS.
export function localizeDeclined(locale) {
  if (locale === "en") {
    return {
      because: ["You chose not to contact the desks, so Chhutti has nothing to compare."],
      missing: "The visitor's consent to contact both desks.",
      askWhom: "Try again and select Confirm actions to ask both desks.",
    };
  }
  if (locale === "hi") {
    return {
      because: ["आपने डेस्क से संपर्क नहीं किया, इसलिए Chhutti के पास तुलना करने के लिए कुछ नहीं है।"],
      missing: "दोनों डेस्क से संपर्क करने की अनुमति नहीं मिली।",
      askWhom: "दोबारा कोशिश करें और 'Confirm actions' चुनें ताकि दोनों डेस्क से पूछा जा सके।",
    };
  }
  return {
    because: ["Aapne desks se contact nahi kiya, isliye Chhutti ke paas compare karne ke liye kuch nahi hai."],
    missing: "Dono desks se contact karne ki permission nahi mili.",
    askWhom: "Dobara try karein aur 'Confirm actions' select karein taaki dono desks se poocha ja sake.",
  };
}

export function localizeUnreadable(locale, sides) {
  const plural = sides.length > 1;
  if (locale === "en") {
    const names = sides.join(" and ");
    return {
      because: [`The ${names} desk${plural ? "s" : ""} sent something Chhutti could not read.`],
      missing: `A readable reply from the ${names} desk${plural ? "s" : ""}.`,
      askWhom: "This is a bug in that desk's bridge, not a disagreement -- it needs a developer, not the family.",
    };
  }
  const names = SIDE_NAMES[locale];
  const sideNames = sides.map((s) => names[s]).join(locale === "hi" ? " और " : " aur ");
  if (locale === "hi") {
    return {
      because: [`${sideNames} डेस्क${plural ? "ों" : ""} ने कुछ ऐसा भेजा जिसे Chhutti समझ नहीं पाया।`],
      missing: `${sideNames} डेस्क${plural ? "ों" : ""} से एक समझ में आने वाला जवाब चाहिए।`,
      askWhom: "यह उस डेस्क के ब्रिज में एक बग है, कोई मतभेद नहीं — इसे डेवलपर देखेगा, परिवार को कुछ करने की ज़रूरत नहीं।",
    };
  }
  return {
    because: [`${sideNames} desk ne kuch aisa bheja jise Chhutti samajh nahi paaya.`],
    missing: `${sideNames} desk se ek samajhne wala jawab chahiye.`,
    askWhom: "Yeh us desk ke bridge mein ek bug hai, koi disagreement nahi — ise developer dekhega, family ko kuch karne ki zaroorat nahi.",
  };
}
