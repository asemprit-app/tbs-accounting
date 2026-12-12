// Defense in depth: restrictive Supabase RLS remains the source of truth.
// Hide owner-only workspaces from client navigation even if lists are cached.
export const PRIVATE_TBS_CLIENT_ID = '1c1153da-0789-4981-a2d0-e2efb320c284';
export const PRIVATE_PERSONAL_CLIENT_ID = 'ca067f47-b0b1-410c-ab16-5ca36f9ac975';
export const PRIVATE_TBS_OWNER_USER_ID = 'b6ea3040-f313-4a4d-a9d6-328e7397f7ce';
export const PRIVATE_WORKSPACE_IDS = Object.freeze([
  PRIVATE_TBS_CLIENT_ID,
  PRIVATE_PERSONAL_CLIENT_ID,
]);

export function canSeeTbsClient(clientId, authUserId) {
  return !PRIVATE_WORKSPACE_IDS.includes(String(clientId)) ||
    String(authUserId) === PRIVATE_TBS_OWNER_USER_ID;
}

export function visibleClientsForUser(clients, authUserId) {
  return (Array.isArray(clients) ? clients : [])
    .filter(client => canSeeTbsClient(client?.id, authUserId));
}
