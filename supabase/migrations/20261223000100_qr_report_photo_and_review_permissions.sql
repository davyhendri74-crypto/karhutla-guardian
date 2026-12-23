-- Karhutla Guardian: QR report photo metadata and supervisor review permissions.
-- Restrict reporter updates to photo_path only; supervisors/admins may update review status.
grant update (photo_path) on public.qr_field_reports to authenticated;

drop policy if exists "reporters attach photo to own pending reports" on public.qr_field_reports;
create policy "reporters attach photo to own pending reports"
on public.qr_field_reports for update to authenticated
using (reporter_id = (select auth.uid()) and verification_status = 'pending')
with check (reporter_id = (select auth.uid()) and verification_status = 'pending');

grant update (verification_status) on public.qr_field_reports to authenticated;

drop policy if exists "supervisors review QR reports" on public.qr_field_reports;
create policy "supervisors review QR reports"
on public.qr_field_reports for update to authenticated
using (exists (
  select 1 from public.kg_user_roles r
  where r.user_id = (select auth.uid())
    and r.role_name in ('admin','supervisor')
))
with check (exists (
  select 1 from public.kg_user_roles r
  where r.user_id = (select auth.uid())
    and r.role_name in ('admin','supervisor')
));
