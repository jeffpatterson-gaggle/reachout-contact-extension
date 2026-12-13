// First-pass risk screen on student free text.
// PROTOTYPE ONLY: production must route student text through Gaggle's existing
// PSS / human-review pipeline (24/7 safety team), not rely on a keyword list.

const RISK_PATTERNS: RegExp[] = [
  /\b(kill|hurt|harm|cut)(ing)?\s+(my\s*self|myself)\b/i,
  /\bsuicid(e|al)\b/i,
  /\b(want|wanna|going)\s+to\s+die\b/i,
  /\bend\s+(my|it)\s+(life|all)\b/i,
  /\bno\s+reason\s+to\s+live\b/i,
  /\bbetter\s+off\s+(dead|without\s+me)\b/i,
  /\bself[\s-]?harm\b/i,
  /\boverdose\b/i,
  /\b(bring|have)\s+a\s+gun\b/i,
  /\b(shoot|stab)\s+(up|someone|them|him|her)\b/i,
];

export function screenText(text: string): { risk: boolean; matched?: string } {
  for (const re of RISK_PATTERNS) {
    const m = text.match(re);
    if (m) return { risk: true, matched: m[0] };
  }
  return { risk: false };
}

export const CRISIS_MESSAGE =
  "Thank you for telling me. You're not alone, and a trusted adult will reach out to you. " +
  "If you are in danger or thinking about hurting yourself right now, call or text 988 " +
  "(Suicide & Crisis Lifeline) or call 911.";
