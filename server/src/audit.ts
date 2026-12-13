import { q } from "./db.js";
import type { SessionUser } from "./auth.js";

export async function audit(
  actor: SessionUser | null,
  entity: string,
  entityId: number | null,
  action: string,
  before: unknown = null,
  after: unknown = null,
) {
  await q(
    `INSERT INTO audit_log (actor_id, actor_email, entity, entity_id, action, before, after)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [actor?.id ?? null, actor?.email ?? "system", entity, entityId, action,
     before === null ? null : JSON.stringify(before),
     after === null ? null : JSON.stringify(after)],
  );
}
