# Client Requests — Production release

Scope: add the existing secure request/message/private-document portal and registered-client email notification to the regular application. Rename Monthly Close / Review Queue to remove 'internal pilot'. Leave Client Health Score excluded.

## Important
- The previous verified Resend delivery test exercised invoice emails, **not Client Requests**. This release adds its own notification endpoint and needs one operational send test with authorized recipient after deployment.
- Request creation is staff-only via RLS; client roles read requests for their linked business and can reply/upload privately under existing Supabase policies.
- Backend resolves the unique contact email in the linked TBS customer directory, or a unique confirmed account when no directory email exists. The recipient is independent of portal access; the browser cannot override it. The client-facing request title, instructions and due date are included in the email. Private attachments remain in the portal.
- If email service rejects sending, the request remains saved and staff sees a clear warning.
- A normal successful Resend response confirms provider acceptance, not inbox delivery.
- Do not publish Health Score; do not change accounting tables or permissions.

## Staff and CFO notification correction
- Both staff admin and staff supervisor (CFO) use the same authenticated notification endpoint. Correct Bearer header parsing and enforce request visibility through the caller's own Supabase RLS.
- Client Requests is included with every authenticated client access plan. Sending a request email does not grant access or require a client account. Missing, invalid or ambiguous contact addresses block email but leave the request saved.
- Staff can explicitly resend a notification for an existing active request from its details. The UI warns that recipients who received it previously may receive another notice. Resending never creates another request.
- A partial provider acceptance is identified as such. Live inbox delivery still requires an authorized operational send.
