-- AlterTable
ALTER TABLE "system_settings" ADD COLUMN     "ai_daily_quota_per_user" INTEGER NOT NULL DEFAULT 30;

-- Compte rapide des appels IA récents d'un utilisateur (quota sur 24 h).
CREATE INDEX "ai_messages_created_at_idx" ON "ai_messages"("created_at");
