import crypto from "node:crypto";
import { q, one } from "../db.js";
import { screenText, CRISIS_MESSAGE } from "../safety.js";
import { FACES, MOOD_SCALE, windowTitleFor } from "./defaults.js";

// ---------- UI directives the extension window knows how to render ----------
export type UI =
  | { kind: "faces"; faces: typeof FACES }
  | { kind: "text"; placeholder?: string; allowSkip?: boolean }
  | { kind: "choices"; options: string[]; allowText?: boolean }
  | { kind: "chat"; placeholder?: string } // free-text chat; counselors can reply
  | { kind: "link"; url: string; label: string }
  | { kind: "redirect"; url: string }      // open this URL in a new pop-up and close the conversation window
  | { kind: "done" };

export type StudentInput =
  | { kind: "face"; value: number }
  | { kind: "choice"; value: string }
  | { kind: "text"; value: string }
  | { kind: "skip" };

interface Conv {
  id: number; student_id: number; program_id: number; status: string; state: any;
}
interface Student { id: number; first_name: string; last_name: string }
interface Program { id: number; key: string; name: string; config: any }

interface Ctx {
  conv: Conv; student: Student; program: Program; cfg: any;
  say(body: string, ui?: UI, meta?: Record<string, unknown>): Promise<void>;
  setState(patch: Record<string, unknown>): Promise<void>;
  setStatus(s: "open" | "live" | "completed" | "dismissed"): Promise<void>;
  flag(reason: string): Promise<void>;
  options: Record<string, any>;
}

interface Handler {
  start(ctx: Ctx): Promise<void>;
  input(ctx: Ctx, input: StudentInput): Promise<void>;
}

const fill = (t: string, s: Student) => t.replaceAll("{firstName}", s.first_name);
const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

async function recentQuestionIds(studentId: number, limit: number): Promise<string[]> {
  const rows = await q<{ qid: string }>(
    `SELECT m.meta->>'questionId' AS qid FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
      WHERE c.student_id=$1 AND m.meta ? 'questionId'
      ORDER BY m.id DESC LIMIT $2`, [studentId, limit]);
  return rows.map((r) => r.qid);
}

function bucketFor(cfg: any, face: number): "low" | "mid" | "high" {
  for (const b of ["low", "mid", "high"] as const) {
    const r = cfg.buckets[b];
    if (face >= r.min && face <= r.max) return b;
  }
  return "mid";
}

/** Shared handling for any free text from a student: risk screen + crisis response. */
async function screenAndRespond(ctx: Ctx, text: string): Promise<boolean> {
  const s = screenText(text);
  if (!s.risk) return false;
  await ctx.flag(`Risk language: "${s.matched}"`);
  await ctx.say(CRISIS_MESSAGE, { kind: "chat" }, { crisis: true });
  await ctx.setStatus("live");
  return true;
}

const CHAT_AFTER_CHECKIN: UI = { kind: "chat", placeholder: "Want to say more? Type here — a counselor may reply." };

// ---------- Program handlers ----------
const handlers: Record<string, Handler> = {
  reachout_proactive: {
    async start(ctx) {
      await ctx.say(fill(pick(ctx.cfg.greetings), ctx.student), { kind: "faces", faces: FACES });
      await ctx.setState({ step: "faces", moodScale: MOOD_SCALE });
    },
    async input(ctx, input) {
      const step = ctx.conv.state.step;
      if (step === "faces" && input.kind === "face") {
        const face = FACES.find((f) => f.value === input.value);
        if (!face) return;
        await q(`UPDATE conversations SET mood_score=$1 WHERE id=$2`, [face.value, ctx.conv.id]);
        await addMessage(ctx.conv.id, "student", face.label, { face: face.value });
        if (face.value <= ctx.cfg.flagFaceAtOrBelow) await ctx.flag(`Selected "${face.label}" (${face.value}/${MOOD_SCALE})`);
        const bucket = bucketFor(ctx.cfg, face.value);
        const recent = await recentQuestionIds(ctx.student.id, ctx.cfg.avoidRepeatLast ?? 5);
        const bank: { id: string; text: string }[] = ctx.cfg.questions[bucket];
        const fresh = bank.filter((qq) => !recent.includes(qq.id));
        const question = pick(fresh.length ? fresh : bank);
        await ctx.say(fill(question.text, ctx.student),
          { kind: "text", placeholder: "Type here…", allowSkip: true },
          { questionId: question.id, bucket });
        await ctx.setState({ step: "answer", bucket });
        return;
      }
      if (step === "answer" && (input.kind === "text" || input.kind === "skip")) {
        if (input.kind === "text") {
          await addMessage(ctx.conv.id, "student", input.value);
          if (await screenAndRespond(ctx, input.value)) return;
        }
        const bucket = ctx.conv.state.bucket as "low" | "mid" | "high";
        if (bucket === "low" && ctx.cfg.lowMoodOfferCounselor) {
          await ctx.say(fill(ctx.cfg.closings.low, ctx.student),
            { kind: "choices", options: ["Yes, please", "No, thanks"] });
          await ctx.setState({ step: "offer" });
          return;
        }
        await ctx.say(fill(ctx.cfg.closings[bucket], ctx.student), CHAT_AFTER_CHECKIN);
        await ctx.setState({ step: "chat" });
        return;
      }
      if (step === "offer" && input.kind === "choice") {
        await addMessage(ctx.conv.id, "student", input.value);
        if (input.value.startsWith("Yes")) {
          await ctx.flag("Student requested counselor contact");
          await ctx.say("Okay. A counselor will reach out soon. You can also type here if you'd like.", { kind: "chat" });
          await ctx.setStatus("live");
        } else {
          await ctx.say("That's okay. I'm here whenever you need me — just click the cat icon. 🐱", CHAT_AFTER_CHECKIN);
        }
        await ctx.setState({ step: "chat" });
        return;
      }
      if ((step === "chat" || ctx.conv.status === "live") && input.kind === "text") {
        await addMessage(ctx.conv.id, "student", input.value);
        await screenAndRespond(ctx, input.value);
      }
    },
  },

  reachout_ai: {
    async start(ctx) {
      await ctx.say(fill(ctx.cfg.greeting, ctx.student),
        { kind: "choices", options: [ctx.cfg.acceptLabel, ctx.cfg.declineLabel] });
    },
    async input(ctx, input) {
      if (input.kind !== "choice") return;
      await addMessage(ctx.conv.id, "student", input.value);
      if (input.value === ctx.cfg.acceptLabel) {
        // No reply: the window opens the ReachOut AI pop-up and closes itself.
        await ctx.say("", { kind: "redirect", url: ctx.cfg.chatUrl }, { hidden: true });
      } else {
        await ctx.say("No problem. I'm always here — just click the cat icon. 🐱", { kind: "done" });
      }
      await ctx.setStatus("completed");
    },
  },

  safety_net: {
    async start(ctx) {
      const catKey = ctx.options.category ?? "general";
      const cat = ctx.cfg.categories[catKey] ?? ctx.cfg.categories.general;
      await ctx.setState({ category: catKey, alertRef: ctx.options.alertRef ?? null });
      const custom = String(ctx.options.customMessage ?? "").trim().slice(0, 1000);
      if (catKey === "custom" && !custom) throw new Error("Enter the custom message to send");
      const opener = catKey === "custom" ? custom : pick(cat.openers as string[]);
      await ctx.say(fill(opener, ctx.student), { kind: "chat" });
    },
    async input(ctx, input) {
      // Prototype: live chat with a counselor. Phase 2: AI agent replies, counselor oversight.
      if (input.kind !== "text") return;
      await addMessage(ctx.conv.id, "student", input.value);
      await screenAndRespond(ctx, input.value);
    },
  },

  absenteeism: {
    async start(ctx) {
      const key = ctx.options.scenario ?? "missed_today";
      const sc = ctx.cfg.scenarios[key];
      await ctx.setState({ scenario: key, step: "prompt" });
      if (sc.choices?.length) {
        await ctx.say(fill(sc.message, ctx.student), { kind: "choices", options: sc.choices, allowText: !!sc.allowText });
      } else {
        // Informational only: closing the window (or the timeout) completes it.
        await ctx.say(fill(sc.message, ctx.student), { kind: "done" });
        await ctx.setState({ informational: true });
      }
    },
    async input(ctx, input) {
      const sc = ctx.cfg.scenarios[ctx.conv.state.scenario];
      if (input.kind === "choice" || input.kind === "text") {
        await addMessage(ctx.conv.id, "student", input.value, input.kind === "choice" ? { choice: input.value } : {});
        if (input.kind === "text" && (await screenAndRespond(ctx, input.value))) return;
        if (ctx.conv.state.step === "prompt") {
          await ctx.say(sc.followUp ?? "Thanks for letting us know.", { kind: "chat" });
          await ctx.setState({ step: "chat" });
          await ctx.setStatus("live");
        }
      }
    },
  },
};

// ---------- Engine API ----------
export async function addMessage(conversationId: number, sender: "student" | "system" | "counselor",
  body: string, meta: Record<string, unknown> = {}, senderUserId: number | null = null) {
  await q(`INSERT INTO messages (conversation_id, sender, sender_user_id, body, meta) VALUES ($1,$2,$3,$4,$5)`,
    [conversationId, sender, senderUserId, body, JSON.stringify(meta)]);
}

async function loadCtx(conversationId: number, options: Record<string, any> = {}): Promise<{ ctx: Ctx; handler: Handler }> {
  const conv = await one<Conv>(`SELECT * FROM conversations WHERE id=$1`, [conversationId]);
  if (!conv) throw new Error("Conversation not found");
  const student = (await one<Student>(`SELECT * FROM students WHERE id=$1`, [conv.student_id]))!;
  const program = (await one<Program>(`SELECT * FROM programs WHERE id=$1`, [conv.program_id]))!;
  const handler = handlers[program.key];
  if (!handler) throw new Error(`No handler for program ${program.key}`);
  const ctx: Ctx = {
    conv, student, program, cfg: program.config, options,
    say: (body, ui, meta = {}) => addMessage(conv.id, "system", body, ui ? { ...meta, ui } : meta),
    async setState(patch) {
      conv.state = { ...conv.state, ...patch };
      await q(`UPDATE conversations SET state=$1 WHERE id=$2`, [JSON.stringify(conv.state), conv.id]);
    },
    async setStatus(s) {
      conv.status = s;
      const closed = s === "completed" || s === "dismissed";
      await q(`UPDATE conversations SET status=$1, closed_at=CASE WHEN $2 THEN now() ELSE closed_at END WHERE id=$3`,
        [s, closed, conv.id]);
    },
    async flag(reason) {
      await q(`UPDATE conversations SET flagged=TRUE,
                 flag_reason = COALESCE(flag_reason || '; ', '') || $1 WHERE id=$2`, [reason, conv.id]);
    },
  };
  return { ctx, handler };
}

export const hashToken = (t: string) => crypto.createHash("sha256").update(t).digest("hex");

/** Create a pending conversation and run the program's opening step. */
export async function createConversation(studentId: number, programKey: string,
  initiatedBy: number | null, options: Record<string, any> = {}) {
  const program = await one<Program & { enabled: boolean }>(`SELECT * FROM programs WHERE key=$1`, [programKey]);
  if (!program || !program.enabled) throw new Error("Program not found or disabled");
  // Window token is issued later, when a heartbeat delivers the conversation (presence.takeDelivery).
  const conv = await one<{ id: number }>(
    `INSERT INTO conversations (student_id, program_id, initiated_by) VALUES ($1,$2,$3) RETURNING id`,
    [studentId, program.id, initiatedBy]);
  const { ctx, handler } = await loadCtx(conv!.id, options);
  try {
    await handler.start(ctx);
  } catch (e) {
    await q(`DELETE FROM conversations WHERE id=$1`, [conv!.id]);
    throw e;
  }
  return { id: conv!.id };
}

export async function handleStudentInput(conversationId: number, input: StudentInput) {
  if (input.kind === "text") {
    input.value = String(input.value ?? "").slice(0, 2000).trim();
    if (!input.value) return;
  }
  const { ctx, handler } = await loadCtx(conversationId);
  if (["completed", "dismissed", "expired", "timed_out"].includes(ctx.conv.status)) return;
  if (ctx.conv.status === "pending") await ctx.setStatus("open");
  await handler.input(ctx, input);
  if (!ctx.conv.state.answered) await ctx.setState({ answered: true });
}

/** What the student window needs to render. */
export async function conversationView(conversationId: number, afterId = 0) {
  const conv = await one(`SELECT c.id, c.status, COALESCE(c.state->>'answered','false')='true' AS answered,
                                 p.key AS program, p.name AS program_name, p.config
                            FROM conversations c JOIN programs p ON p.id=c.program_id WHERE c.id=$1`, [conversationId]);
  const window_title = windowTitleFor(conv.program, conv.config);
  delete conv.config;
  const msgs = await q(`SELECT id, sender, body, meta, created_at FROM messages
                         WHERE conversation_id=$1 AND id>$2 ORDER BY id`, [conversationId, afterId]);
  const lastUi = await one<{ ui: UI }>(
    `SELECT meta->'ui' AS ui FROM messages WHERE conversation_id=$1 AND meta ? 'ui' ORDER BY id DESC LIMIT 1`,
    [conversationId]);
  // Students never see internal metadata (bucket, question ids).
  const messages = msgs.filter((m: any) => !m.meta?.hidden)
    .map((m: any) => ({ id: m.id, sender: m.sender, body: m.body, face: m.meta?.face ?? undefined, created_at: m.created_at }));
  const lastId = msgs.length ? msgs[msgs.length - 1].id : afterId;
  return { ...conv, window_title, messages, lastId, ui: lastUi?.ui ?? { kind: "done" } };
}
