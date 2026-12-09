# Restoring the Bubbles database

The nightly backup (`.github/workflows/backup.yml`) makes a compressed `pg_dump` of the database, encrypted with an `age` public key
on the runner. The encrypted file is kept as a workflow artifact for 14 days. The job does nothing until two repository secrets exist.

## Turn it on (owner, once)

1. Make an `age` key pair on your own computer: `age-keygen -o bubbles-backup.key`. Keep `bubbles-backup.key` somewhere safe and
   **not** in the repository. Without it a backup cannot be opened.
2. Add repository secrets (Settings > Secrets and variables > Actions):
   - `BACKUP_PUBLIC_KEY`: the line starting `age1...` from the key file (the public part).
   - `SUPABASE_DB_URL`: a Postgres connection string for the database with read access (the Supabase "Connect" string, using the
     session pooler). Treat it like a password.
3. Run the workflow once by hand (Actions > Nightly encrypted database backup > Run workflow) and check that an artifact appears.

If the job prints "Backups are off", a secret is missing. The database dump includes health data: never paste it anywhere, and keep the
artifacts private to the repository.

## Restore (test this once on a throwaway database)

1. Download the artifact `bubbles-backup-<run id>` from the run page and unzip it.
2. Decrypt it with your private key, then check the file:

       age -d -i bubbles-backup.key -o bubbles.sql.gz bubbles-20261209T031700Z.sql.gz.age
       gunzip -t bubbles.sql.gz && echo "archive ok"

3. Restore it into a **new, empty** database. Never restore over the live project. A new Supabase project or a local Postgres 17 works:

       docker run --rm -d --name bubbles-restore -e POSTGRES_PASSWORD=test -p 54329:5432 postgres:17
       gunzip -c bubbles.sql.gz | docker exec -i bubbles-restore psql -U postgres -v ON_ERROR_STOP=0 -q

   Errors about Supabase-managed roles or extensions are expected on a plain Postgres. Check the tables instead:

       docker exec bubbles-restore psql -U postgres -c "select count(*) from public.health_events;"

4. Compare a few counts with the live project (for example users and `messages`). They should match the time of the backup, give or take
   the last day.
5. Record the date, the run id and the result in `DECISIONS.md`. The first successful test is the one that proves the backup works.

## Notes

- The dump uses `--no-owner --no-privileges`, so it restores without the original roles.
- Keep the Postgres image tag (`postgres:17` in the workflow) equal to the live server's major version. If Supabase upgrades, change the tag.
- Row-level security is part of the schema in the dump. A restored copy is still private data: do not point the app at it.
- Backups do not replace `Delete my data`: a deleted person can still be in an older artifact for up to 14 days.
