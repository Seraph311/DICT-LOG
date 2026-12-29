/**
 * Append an audit row using the caller's transaction/client so the audit entry
 * commits or rolls back with the change it describes. `actorId` is null for
 * anonymous/public actions (public visitor Time In, public CSM, visitor checkout).
 * Sensitive fields (passwords, contact numbers, email) must not be placed in
 * `details`; the admin audit endpoint also redacts known sensitive keys on read.
 */
export async function writeAudit(client, { actorId, action, entity, entityId, details }) {
  await client.query(
    `INSERT INTO audit_log (actor_id, action, entity, entity_id, details)
     VALUES ($1, $2, $3, $4, $5)`,
    [actorId, action, entity, String(entityId), JSON.stringify(details ?? {})],
  );
}
