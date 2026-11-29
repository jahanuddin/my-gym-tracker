# Optional cloud sync preparation

The browser app uses local storage and works offline. This directory contains the database migration for a future Supabase integration. Applying it to a project creates a database schema. Connecting the tracker requires a separate client implementation and owner approval.

## Test the schema locally

1. Install the Supabase CLI and Docker. Start an isolated development project in a temporary directory with `supabase init`.
2. Copy the SQL file in this directory’s `migrations/` folder into your development project’s `supabase/migrations/` folder. Run `supabase start` and `supabase migration up --local`.
3. Use two synthetic accounts. Sign in separately as each account and verify that users can create, read, edit and delete their own data. Verify that anonymous reads, attempts to read another account and attempts to assign rows to another owner are denied.
4. Sign in with a synthetic account and call `delete_own_training_account`. Confirm that the account and its sessions, snapshots and health entries are deleted. Verify that a different account still has access to its own rows.

## Connect the tracker after approval

- Use Supabase Auth with email verification and configure redirect allowlists for the exact GitHub Pages URL. Keep service-role keys and dashboard credentials in the backend or a secret store. Use the publishable API key for the browser and require an authenticated session for every cloud action.
- Ask before enabling workout sync. Ask separately before syncing recovery data. Photos and Apple imports can stay in browser storage. Build a backup payload from a verified allowlist to keep health data and personal notes out of automatic workout snapshots unless the user has selected those fields.
- Preserve stable session IDs. Use an update filtered by the last read `revision`. If the client gets no row back, keep the local edit and prompt the user to resolve the conflict. Queue edits offline and use deletion markers that can be reconciled across devices before removing rows.
- Add scheduled private backups only after the owner chooses a retention period. Keep backups immutable and include export and deletion controls. Test restore before releasing sync. Never use real records for schema testing.
- Require a fresh sign-in and a clear confirmation in the account deletion UI. Delete the cloud account, sign the browser out and let the user explicitly choose whether to remove its local data. Review provider backup retention and token expiry in the privacy notice before releasing.
