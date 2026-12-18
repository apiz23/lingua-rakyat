-- Harden public.lr_documents against direct PostgREST access.
--
-- The backend public catalogue reads lr_documents with the anon key, while the
-- service role remains privileged and bypasses RLS. Earlier migrations enabled
-- RLS on the other publication tables but never on lr_documents, so a leaked
-- anon key could read draft/private/unclassified rows (including storage_path,
-- public_url and error_message). This additive, idempotent migration:
--
--   1. enables RLS on public.lr_documents;
--   2. revokes all table privileges from anon/authenticated;
--   3. grants SELECT only on the explicit public catalogue/eligibility columns
--      (never storage_path, public_url or error_message);
--   4. adds a SELECT policy exposing only currently public, published, ready
--      rows with complete approval metadata and non-expired status.
--
-- The backend remains the authoritative eligibility boundary: it still checks
-- the trusted source registry (verification, usage rights, freshness), the
-- current approved revision and policy overrides on every row. The policy here
-- is defense-in-depth for direct PostgREST access.
--
-- The service_role bypasses RLS and retains full-table access for admin,
-- ingestion and audited fallback flows; do not force RLS on the table and do
-- not revoke service_role privileges. Backend anon queries must select only
-- PUBLIC_CATALOGUE_COLUMNS from backend/routers/documents.py.
--
-- Review before applying. This migration is not run by the application.
-- LIVE POSTURE MUST STILL BE VERIFIED: repository SQL does not prove deployed
-- grants, RLS, policies or PostgREST schema-cache state. Run the read-only
-- inventory and negative anon/authenticated tests in staging (public rows
-- readable; draft/private/expired/processing rows hidden; storage metadata and
-- writes denied) before relying on this posture, and confirm supabase/schema.sql
-- matches the deployed state.

alter table public.lr_documents enable row level security;

revoke all on table public.lr_documents from anon, authenticated;

grant select (
  id,
  name,
  size_bytes,
  chunk_count,
  status,
  uploaded_at,
  is_featured,
  agency,
  visibility_scope,
  publication_status,
  source_id,
  source_type,
  owner_type,
  owner_id,
  approved_by,
  approved_at,
  published_at,
  expires_at,
  last_verified_at,
  document_version,
  current_revision
) on table public.lr_documents to anon, authenticated;

drop policy if exists lr_documents_public_select on public.lr_documents;
create policy lr_documents_public_select on public.lr_documents
  for select
  to anon, authenticated
  using (
    visibility_scope = 'public'
    and publication_status = 'published'
    and status = 'ready'
    and nullif(btrim(source_id), '') is not null
    and nullif(btrim(source_type), '') is not null
    and owner_type in ('system', 'operator', 'telegram_chat')
    and (owner_type <> 'telegram_chat' or nullif(btrim(owner_id), '') is not null)
    and nullif(btrim(approved_by), '') is not null
    and approved_at is not null
    and published_at is not null
    and approved_at <= published_at
    and published_at <= now()
    and last_verified_at is not null
    and last_verified_at <= now()
    and (expires_at is null or expires_at > now())
    and current_revision > 0
  );

notify pgrst, 'reload schema';
