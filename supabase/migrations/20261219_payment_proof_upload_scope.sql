-- ============================================================
-- PHASE 2 HARDENING — payment proof uploads are scoped to the
-- client's own storage folder.
--
-- 20261217_deals_and_payments.sql allowed any authenticated user
-- to upload anywhere inside the payment-screenshots bucket. The UI
-- already writes to <client uuid>/<deal uuid>/<timestamp>-<file>,
-- so the policy can enforce that prefix: a client can no longer
-- plant a file inside another client's folder (the bucket is
-- public-read, so admins resolve proofs by path).
-- ============================================================

drop policy if exists payment_proofs_write on storage.objects;
create policy payment_proofs_write on storage.objects
    for insert to authenticated
    with check (
        bucket_id = 'payment-screenshots'
        and (
            (storage.foldername(name))[1] = auth.uid()::text
            or public.is_admin(auth.uid())
        )
    );

-- Keep deletes symmetric: a client only removes their own uploads.
drop policy if exists payment_proofs_delete on storage.objects;
create policy payment_proofs_delete on storage.objects
    for delete to authenticated
    using (
        bucket_id = 'payment-screenshots'
        and (owner = auth.uid() or public.is_admin(auth.uid()))
    );
