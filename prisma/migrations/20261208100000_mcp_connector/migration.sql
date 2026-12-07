-- AlterTable
ALTER TABLE "public"."api_tokens" ADD COLUMN     "scopes" TEXT[] DEFAULT ARRAY['applications:read', 'applications:write', 'ai:run']::TEXT[];

-- CreateTable
CREATE TABLE "public"."mcp_activity" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "client" VARCHAR(100) NOT NULL,
    "tool" VARCHAR(60) NOT NULL,
    "summary" VARCHAR(300) NOT NULL,
    "changed" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mcp_activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."oauth_clients" (
    "id" TEXT NOT NULL,
    "clientId" VARCHAR(64) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "redirectUris" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."oauth_codes" (
    "id" TEXT NOT NULL,
    "codeHash" VARCHAR(64) NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "redirectUri" VARCHAR(500) NOT NULL,
    "codeChallenge" VARCHAR(128) NOT NULL,
    "scopes" TEXT[],
    "resource" VARCHAR(500),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."oauth_tokens" (
    "id" TEXT NOT NULL,
    "accessHash" VARCHAR(64) NOT NULL,
    "refreshHash" VARCHAR(64) NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scopes" TEXT[],
    "accessExpiresAt" TIMESTAMP(3) NOT NULL,
    "refreshExpiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "mcp_activity_userId_createdAt_idx" ON "public"."mcp_activity"("userId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "oauth_clients_clientId_key" ON "public"."oauth_clients"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_codes_codeHash_key" ON "public"."oauth_codes"("codeHash");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_tokens_accessHash_key" ON "public"."oauth_tokens"("accessHash");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_tokens_refreshHash_key" ON "public"."oauth_tokens"("refreshHash");

-- CreateIndex
CREATE INDEX "oauth_tokens_userId_idx" ON "public"."oauth_tokens"("userId");

-- AddForeignKey
ALTER TABLE "public"."mcp_activity" ADD CONSTRAINT "mcp_activity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."oauth_codes" ADD CONSTRAINT "oauth_codes_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "public"."oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."oauth_codes" ADD CONSTRAINT "oauth_codes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."oauth_tokens" ADD CONSTRAINT "oauth_tokens_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "public"."oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."oauth_tokens" ADD CONSTRAINT "oauth_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

