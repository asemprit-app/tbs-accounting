// Defense in depth: the matching Supabase restrictive RLS policies are the
// authoritative permission boundary. UI scoping prevents accidentally showing
// the private workspace in navigation or cached client lists.
export const PRIVATE_TBS_CLIENT_ID = '1c1153da-0789-4981-a2d0-e2efb320c284';
export const PRIVATE_TBS_OWNER_USER_ID = 'b6ea3040-f313-4a4d-a9d6-328e7397f7ce';

export function canSeeTbsClient(clientId, authUserId) {
  return String(clientId) !== PRIVATE_TBS_CLIENT_ID ||
    String(authUserId) === PRIVATE_TBS_OWNER_USER_ID;
}

export function visibleClientsForUser(clients, authUserId) {
  return (Array.isArray(clients) ? clients : [])
    .filter(client => canSeeTbsClient(client?.id, authUserId));
}
