# Database

The vault's tables, row-level rules and private storage.

- `migrations/`: every change to the database, in order. Applied to the Supabase project as they're merged (through the Supabase connector or the SQL editor), never edited afterwards. A change means a new file.
- `tests/stranger_is_refused.sql`: proves a second signed-in account, and a signed-out visitor, can see and change nothing, while the owner can. It runs inside a transaction that rolls back, so it leaves no trace. It ends by raising `ALL CHECKS PASSED`; any other message is a failure. GitHub runs it on every pull request (the Database check), on an empty database built from all the migrations. Run it on the real project after applying one.
- `tests/run_local.sh`: what GitHub runs. `tests/local_supabase.sql` stands in for the parts of Supabase the migrations need.

## How the locks fit together

1. **Google** lets in only the test users listed in Google Cloud (Testing mode).
2. **Supabase Auth** has sign-ups off, so no new accounts can be made.
3. **The app** lets in only `OWNER_EMAIL` (`web/src/lib/auth.ts`), and fails closed if that setting is missing.
4. **The database** allows a row only to its owner, and only if that owner is the one recorded in `private.app_owner` (by user id, never by email address). Storage follows the same rule, and uploads must go to a path the app reserved first.
