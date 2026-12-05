-- Run on the designated staging project after applying the publication migrations.
begin read only;

do $$
declare
  relation regclass;
  operation regprocedure;
  browser_role text;
begin
  foreach relation in array array[
    'public.lr_admin_roles'::regclass,
    'public.admin_audit_log'::regclass,
    'public.document_revisions'::regclass,
    'public.ingestion_jobs'::regclass
  ] loop
    if not (select relrowsecurity from pg_class where oid = relation) then
      raise exception 'RLS disabled on %', relation;
    end if;
    foreach browser_role in array array['anon', 'authenticated'] loop
      if has_table_privilege(browser_role, relation, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
        or has_any_column_privilege(browser_role, relation, 'SELECT, INSERT, UPDATE, REFERENCES') then
        raise exception '% has direct access to %', browser_role, relation;
      end if;
    end loop;
  end loop;

  foreach operation in array array[
    'public.review_document_revision(text,integer,text,text,text)'::regprocedure,
    'public.review_current_document_revision(text,integer,text,text,text)'::regprocedure,
    'public.promote_document_revision(text,integer,integer,text,text,text)'::regprocedure
  ] loop
    if has_function_privilege('anon', operation, 'EXECUTE')
      or has_function_privilege('authenticated', operation, 'EXECUTE')
      or not has_function_privilege('service_role', operation, 'EXECUTE') then
      raise exception 'Unexpected execution grants for %', operation;
    end if;
  end loop;

  if not exists (select 1 from storage.buckets where id = 'documents' and public is false) then
    raise exception 'The documents bucket must exist and be private';
  end if;

  if not (select relrowsecurity from pg_class where oid = 'storage.objects'::regclass) then
    raise exception 'RLS disabled on storage.objects';
  end if;
end $$;

select policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
order by policyname;

rollback;
