// Default program definitions. Admins edit these in the console (Programs screen);
// the seed only inserts them if the program row doesn't exist yet.

// 8-point mood scale. The extension draws each value as an illustrated cat face (extension/faces.js).
export const MOOD_SCALE = 8;
export const FACES = [
  { value: 1, label: "Very unhappy" },
  { value: 2, label: "Sad" },
  { value: 3, label: "Down" },
  { value: 4, label: "Meh" },
  { value: 5, label: "Okay" },
  { value: 6, label: "Good" },
  { value: 7, label: "Happy" },
  { value: 8, label: "Ecstatic" },
];
/** Buckets for the 8-point scale: bottom 3 sad, middle 2, top 3 happy. */
export const BUCKETS_8 = { low: { min: 1, max: 3 }, mid: { min: 4, max: 5 }, high: { min: 6, max: 8 } };

export const DEFAULT_PROGRAMS = [
  {
    key: "reachout_proactive",
    name: "ReachOut ProActive",
    description: "Daily mood check-in: 10-face scale, follow-up question from a rotating bank.",
    config: {
      windowTitle: "ReachOut ProActive",
      autoInitiate: true,
      cooldownHours: 20,          // at most one check-in per ~day per student
      avoidRepeatLast: 5,         // don't reuse any of the student's last N questions
      greetings: [
        "Hi {firstName}! How are you feeling today?",
        "Hey {firstName}, quick check-in — how's today going?",
        "Hi {firstName}. Pick the face that matches how you feel right now.",
      ],
      buckets: { low: { min: 1, max: 3 }, mid: { min: 4, max: 5 }, high: { min: 6, max: 8 } },
      questions: {
        high: [
          { id: "h1", text: "That's great! What's making you happy today?" },
          { id: "h2", text: "Love to hear it. What's been the best part of your day?" },
          { id: "h3", text: "Awesome! Anything you're looking forward to?" },
          { id: "h4", text: "Nice! Who or what helped make today a good one?" },
        ],
        mid: [
          { id: "m1", text: "What made you choose that face?" },
          { id: "m2", text: "What's been going on?" },
          { id: "m3", text: "Thanks for sharing. Anything on your mind today?" },
          { id: "m4", text: "How has school been feeling this week?" },
        ],
        low: [
          { id: "l1", text: "I'm sorry you're feeling this way. Do you want to talk about it?" },
          { id: "l2", text: "That sounds hard. What's been weighing on you?" },
          { id: "l3", text: "Thank you for being honest. What's going on today?" },
          { id: "l4", text: "I'm here. Do you want to tell me what happened?" },
        ],
      },
      closings: {
        high: "Thanks for checking in — keep it up! 🐱",
        mid: "Thanks for sharing. Remember you can find me anytime with the cat icon in your toolbar.",
        low: "Thank you for telling me. Would you like a counselor to reach out to you?",
      },
      lowMoodOfferCounselor: true,
      flagFaceAtOrBelow: 2,       // auto-flag "Very unhappy" and "Sad" for counselor follow-up
    },
  },
  {
    key: "reachout_ai",
    name: "ReachOut AI Chat",
    description: "Invites the student to talk to the ReachOut AI companion.",
    config: {
      windowTitle: "ReachOut AI Initiated",
      autoInitiate: false,
      cooldownHours: 72,
      greeting:
        "Hi {firstName}! Do you want to talk? If not, you can always find me by clicking the small cat icon in the top right of your browser toolbar.",
      chatUrl: "https://demo.ai.reachout.gaggle.services/",
      acceptLabel: "Yes, let's talk",
      declineLabel: "Not right now",
    },
  },
  {
    key: "safety_net",
    name: "Safety Net",
    description: "Follow-up check-in tied to a Gaggle QCon or PSS alert category.",
    config: {
      windowTitle: "SafetyNet Checkin",
      autoInitiate: false,       // initiated by a counselor against a specific alert
      cooldownHours: 24,
      categories: {
        bullying: {
          label: "Bullying",
          openers: [
            "I know there has been a lot of bullying at school lately. How are you doing?",
            "Hey {firstName}, things at school can get rough. How are you holding up?",
          ],
        },
        depression_anxiety: {
          label: "Depression / anxiety",
          openers: [
            "I know things have been tough lately. Are you doing okay?",
            "Hi {firstName}, just checking in. How have you been feeling this week?",
          ],
        },
        self_harm: {
          label: "Self-harm",
          openers: [
            "Hi {firstName}, I wanted to check in on you. How are you doing today?",
          ],
        },
        custom: {
          label: "Custom message",
          openers: [],              // the counselor types the opening message when starting it
        },
        general: {
          label: "General concern",
          openers: ["Hi {firstName}, I wanted to see how you're doing. Want to talk?"],
        },
      },
    },
  },
  {
    key: "absenteeism",
    name: "Absenteeism",
    description: "Messages driven by school attendance data.",
    config: {
      windowTitle: "Attendance",
      autoInitiate: false,       // becomes automatic once attendance feed is connected
      cooldownHours: 12,
      scenarios: {
        missed_today: {
          label: "Missed school today",
          message: "We missed you at school today, {firstName}. Will you be here tomorrow?",
          choices: [
            "Yes, I'll be there",
            "No, I still feel sick",
            "I'm not sure",
            "I'm not in the mood for school",
          ],
          allowText: true,
          followUp: "Thanks for letting us know. If you want to talk with a counselor, type below.",
        },
        perfect_week: {
          label: "Perfect attendance week",
          message: "Great job making it to school every day this week, {firstName}! 🎉",
          choices: [],
          allowText: false,
        },
      },
    },
  },
];

/** Pop-up window title per program (admins can override with config.windowTitle). */
export const DEFAULT_WINDOW_TITLES: Record<string, string> = {
  reachout_proactive: "ReachOut ProActive",
  reachout_ai: "ReachOut AI Initiated",
  safety_net: "SafetyNet Checkin",
  absenteeism: "Attendance",
};
export const windowTitleFor = (key: string, config: any) =>
  (config?.windowTitle as string) || DEFAULT_WINDOW_TITLES[key] || "ReachOut";
