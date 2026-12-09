-- Token-light job descriptions: keep a compact digest instead of full text.
ALTER TABLE "Application" ADD COLUMN "jdDigest" JSONB;
