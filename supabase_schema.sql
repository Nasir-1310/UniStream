-- ╔══════════════════════════════════════════════════════════════════════╗
-- ║  UniStream Downloader — Supabase schema (v2, fresh install)               ║
-- ║  Run in: Supabase Dashboard → SQL Editor → New query → Run.          ║
-- ║                                                                      ║
-- ║  Upgrading a project that already has users or download logs? Run    ║
-- ║  supabase_migration_v2.sql instead: it keeps and backfills old data. ║
-- ╚══════════════════════════════════════════════════════════════════════╝

BEGIN;

SET LOCAL client_min_messages = warning;

-- ── 1. USERS — accounts, access status and daily download quota ─────────
CREATE TABLE IF NOT EXISTS public.users (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier          text NOT NULL UNIQUE,          -- login key; the email for new accounts
  status              text NOT NULL DEFAULT 'pending'
                        CONSTRAINT users_status_check
                        CHECK (status IN ('approved', 'pending', 'blocked')),
  name                text,
  note                text,                          -- institution/department or admin note
  email               text,                          -- lowercase
  phone               text,                          -- E.164, e.g. +8801XXXXXXXXX
  password_hash       text,                          -- scrypt; never sent to clients
  temp_password       boolean NOT NULL DEFAULT false, -- true until the user picks their own
  daily_limit         integer
                        CONSTRAINT users_daily_limit_check
                        CHECK (daily_limit IS NULL OR daily_limit >= -1),
                                                     -- NULL = default setting, -1 = unlimited
  downloads_today     integer NOT NULL DEFAULT 0,    -- counter for usage_date
  usage_date          date,                          -- local (APP_TIMEZONE) day of downloads_today
  total_downloads     integer NOT NULL DEFAULT 0,
  approved_at         timestamptz,
  credentials_sent_at timestamptz,
  last_login_at       timestamptz,
  last_download_at    timestamptz,
  created_at          timestamptz DEFAULT now(),
  updated_at          timestamptz DEFAULT now()
);

-- ── 2. DOWNLOAD LOGS — one row per completed download ───────────────────
CREATE TABLE IF NOT EXISTS public.download_logs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid REFERENCES public.users (id) ON DELETE SET NULL,
  identifier  text NOT NULL,                         -- kept after the account is deleted
  url         text NOT NULL,
  title       text,
  platform    text,                                  -- YouTube, Facebook, Instagram
  quality     text,                                  -- e.g. "1080p MP4", "MP3"
  file_size   bigint,                                -- bytes
  created_at  timestamptz DEFAULT now()
);

-- ── 3. APP SETTINGS — values the admin can change at runtime ────────────
CREATE TABLE IF NOT EXISTS public.app_settings (
  key         text PRIMARY KEY,
  value       text NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.app_settings (key, value)
VALUES ('default_daily_limit', '4')
ON CONFLICT (key) DO NOTHING;

-- ── 4. Indexes ──────────────────────────────────────────────────────────
-- Unique indexes allow many NULLs, so accounts without a phone are fine.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON public.users (email);
CREATE UNIQUE INDEX IF NOT EXISTS users_phone_key ON public.users (phone);
CREATE INDEX IF NOT EXISTS idx_users_status    ON public.users (status);
CREATE INDEX IF NOT EXISTS idx_users_created   ON public.users (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_logs_created    ON public.download_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_logs_user       ON public.download_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_logs_platform   ON public.download_logs (platform);
CREATE INDEX IF NOT EXISTS idx_logs_identifier ON public.download_logs (identifier);

-- ── 5. updated_at trigger ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS users_updated_at ON public.users;
CREATE TRIGGER users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS app_settings_updated_at ON public.app_settings;
CREATE TRIGGER app_settings_updated_at
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- ── 6. Functions used by the backend ────────────────────────────────────
-- One atomic statement, so parallel downloads can never lose a count. The
-- day rolls over when p_today (the app's local date) differs from usage_date.
CREATE OR REPLACE FUNCTION public.record_user_download(p_user_id uuid, p_today date)
RETURNS integer
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  UPDATE public.users
     SET downloads_today  = CASE WHEN usage_date = p_today THEN downloads_today + 1 ELSE 1 END,
         usage_date       = p_today,
         total_downloads  = total_downloads + 1,
         last_download_at = now()
   WHERE id = p_user_id
  RETURNING downloads_today;
$$;

-- Daily downloads per platform, bucketed by the app's local calendar day.
CREATE OR REPLACE FUNCTION public.download_stats(p_since timestamptz, p_tz text)
RETURNS TABLE (day date, platform text, downloads bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT (l.created_at AT TIME ZONE p_tz)::date,
         coalesce(l.platform, ''),
         count(*)
    FROM public.download_logs AS l
   WHERE l.created_at >= p_since
   GROUP BY 1, 2
   ORDER BY 1, 2;
$$;

-- ── 7. Access: only the backend (service role) may touch this data ─────
REVOKE EXECUTE ON FUNCTION public.record_user_download(uuid, date) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.download_stats(timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_user_download(uuid, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.download_stats(timestamptz, text) TO service_role;

REVOKE ALL ON TABLE public.users, public.download_logs, public.app_settings FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
   ON TABLE public.users, public.download_logs, public.app_settings TO service_role;

-- Row Level Security with no policies: the public API keys see nothing.
ALTER TABLE public.users         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.download_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings  ENABLE ROW LEVEL SECURITY;

-- ── 8. Credits and top-ups ─────────────────────────────────────────────
-- Credits: the balance, what was used and paid so far, and when the free
-- credits were given. Changed only through move_credits() below.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS credits            integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS credits_used       integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS taka_paid          integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS welcome_credits_at timestamptz;

ALTER TABLE public.download_logs
  ADD COLUMN IF NOT EXISTS credits integer;

-- Every change of a balance, one line each.
CREATE TABLE IF NOT EXISTS public.credit_entries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('welcome', 'topup', 'download', 'refund', 'adjust')),
  amount      integer NOT NULL,
  balance     integer NOT NULL,
  note        text,
  ref         text,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS idx_credit_entries_user ON public.credit_entries (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_credit_entries_created ON public.credit_entries (created_at);
-- The same download, top-up or welcome gift can never be booked twice.
CREATE UNIQUE INDEX IF NOT EXISTS credit_entries_ref_key ON public.credit_entries (kind, ref);

-- bKash payments people report; an admin checks and approves them.
CREATE TABLE IF NOT EXISTS public.topups (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid REFERENCES public.users (id) ON DELETE SET NULL,
  identifier  text NOT NULL DEFAULT '',
  taka        integer NOT NULL CHECK (taka > 0),
  credits     integer NOT NULL CHECK (credits > 0),
  sender      text NOT NULL,
  trx_id      text NOT NULL,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_at  timestamptz
);
CREATE INDEX IF NOT EXISTS idx_topups_status ON public.topups (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_topups_user ON public.topups (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS topups_trx_key ON public.topups (trx_id) WHERE status <> 'rejected';

-- Adds or takes credits and writes the ledger line, all or nothing. Returns
-- the new balance, -1 when there are not enough, NULL for an unknown account.
CREATE OR REPLACE FUNCTION public.move_credits(
  p_user_id uuid, p_amount integer, p_kind text, p_ref text, p_note text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_balance integer;
BEGIN
  -- The lock makes parallel downloads of one account wait for each other.
  SELECT credits INTO v_balance FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF p_ref IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.credit_entries WHERE kind = p_kind AND ref = p_ref
  ) THEN
    RETURN v_balance;
  END IF;
  IF v_balance + p_amount < 0 THEN
    RETURN -1;
  END IF;

  v_balance := v_balance + p_amount;
  UPDATE public.users
     SET credits            = v_balance,
         credits_used       = greatest(0, credits_used
                                - CASE WHEN p_kind IN ('download', 'refund') THEN p_amount ELSE 0 END),
         welcome_credits_at = CASE WHEN p_kind = 'welcome' THEN now() ELSE welcome_credits_at END
   WHERE id = p_user_id;
  IF p_amount <> 0 THEN
    INSERT INTO public.credit_entries (user_id, kind, amount, balance, note, ref)
    VALUES (p_user_id, p_kind, p_amount, v_balance, p_note, p_ref);
  END IF;
  RETURN v_balance;
END;
$$;

-- Approves or rejects one waiting top-up. The row lock keeps two admins (or
-- a double click) from paying it out twice.
CREATE OR REPLACE FUNCTION public.decide_topup(
  p_id uuid, p_approve boolean, p_taka integer, p_credits integer, p_note text
)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_topup   public.topups%ROWTYPE;
  v_taka    integer;
  v_credits integer;
BEGIN
  SELECT * INTO v_topup FROM public.topups WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'missing';
  END IF;
  IF v_topup.status <> 'pending' THEN
    RETURN v_topup.status;
  END IF;

  v_taka := coalesce(p_taka, v_topup.taka);
  v_credits := coalesce(p_credits, v_topup.credits);
  IF p_approve THEN
    IF v_topup.user_id IS NULL OR public.move_credits(
      v_topup.user_id, v_credits, 'topup', p_id::text, v_taka || ' Tk · ' || v_topup.trx_id
    ) IS NULL THEN
      RETURN 'no_account';
    END IF;
    UPDATE public.users SET taka_paid = taka_paid + v_taka WHERE id = v_topup.user_id;
  END IF;

  UPDATE public.topups
     SET status     = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
         taka       = v_taka,
         credits    = v_credits,
         note       = p_note,
         decided_at = now()
   WHERE id = p_id;
  RETURN 'done';
END;
$$;

CREATE OR REPLACE FUNCTION public.credit_totals()
RETURNS TABLE (balance bigint, used bigint, taka bigint, pending_topups bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT coalesce(sum(u.credits), 0)::bigint,
         coalesce(sum(u.credits_used), 0)::bigint,
         coalesce(sum(u.taka_paid), 0)::bigint,
         (SELECT count(*) FROM public.topups AS t WHERE t.status = 'pending')
    FROM public.users AS u;
$$;

-- Credits used and taka received per day of the app's own calendar.
CREATE OR REPLACE FUNCTION public.credit_stats(p_since timestamptz, p_tz text)
RETURNS TABLE (day date, used bigint, taka bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT x.day, sum(x.used)::bigint, sum(x.taka)::bigint
    FROM (
      SELECT (e.created_at AT TIME ZONE p_tz)::date AS day, -e.amount AS used, 0 AS taka
        FROM public.credit_entries AS e
       WHERE e.kind IN ('download', 'refund') AND e.created_at >= p_since
      UNION ALL
      SELECT (t.decided_at AT TIME ZONE p_tz)::date, 0, t.taka
        FROM public.topups AS t
       WHERE t.status = 'approved' AND t.decided_at >= p_since
    ) AS x
   GROUP BY x.day
   ORDER BY x.day;
$$;

REVOKE EXECUTE ON FUNCTION public.move_credits(uuid, integer, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.decide_topup(uuid, boolean, integer, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.credit_totals() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.credit_stats(timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.move_credits(uuid, integer, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.decide_topup(uuid, boolean, integer, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.credit_totals() TO service_role;
GRANT EXECUTE ON FUNCTION public.credit_stats(timestamptz, text) TO service_role;

REVOKE ALL ON TABLE public.credit_entries, public.topups FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.credit_entries, public.topups TO service_role;
ALTER TABLE public.credit_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topups         ENABLE ROW LEVEL SECURITY;

COMMIT;

-- Make the API see the new tables and functions immediately.
NOTIFY pgrst, 'reload schema';

-- Accounts are created from the app: users request access on the sign-in
-- page, or the admin adds them in the admin panel (which also generates and
-- emails a password). There is no need to insert users here.
