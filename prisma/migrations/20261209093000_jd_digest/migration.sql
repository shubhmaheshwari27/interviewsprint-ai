-- Token-light job descriptions: keep a compact digest instead of full text.
-- (Replaces 20261209090000_jd_digest, which used the wrong table name and changed nothing.)
ALTER TABLE "public"."applications" ADD COLUMN IF NOT EXISTS "jdDigest" JSONB;
