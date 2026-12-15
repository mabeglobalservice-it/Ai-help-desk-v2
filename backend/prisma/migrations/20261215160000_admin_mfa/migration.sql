-- Étape 5 : double authentification (TOTP) et codes de secours.
ALTER TYPE "LoginEventReason" ADD VALUE 'WRONG_MFA_CODE';
ALTER TYPE "LoginEventReason" ADD VALUE 'MFA_TOO_MANY_ATTEMPTS';
ALTER TYPE "LoginEventReason" ADD VALUE 'SUCCESS_RECOVERY_CODE';

ALTER TABLE "users"
  ADD COLUMN "mfa_secret" TEXT,
  ADD COLUMN "mfa_pending_secret" TEXT,
  ADD COLUMN "mfa_enabled_at" TIMESTAMP(3),
  ADD COLUMN "mfa_recovery_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "mfa_last_used_step" INTEGER;

ALTER TABLE "system_settings"
  ADD COLUMN "require_admin_mfa" BOOLEAN NOT NULL DEFAULT false;
