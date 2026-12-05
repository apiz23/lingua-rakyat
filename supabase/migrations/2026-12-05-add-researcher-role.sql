-- Allow the 'researcher' role in lr_admin_roles for evaluation endpoints.

alter table public.lr_admin_roles
  drop constraint if exists lr_admin_roles_role_check;

alter table public.lr_admin_roles
  add constraint lr_admin_roles_role_check
  check (role in ('super_admin', 'document_manager', 'reviewer', 'publisher', 'auditor', 'researcher'));
