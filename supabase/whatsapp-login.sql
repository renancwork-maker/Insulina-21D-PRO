BEGIN;

-- Supabase Auth stores phone numbers as digits, without the leading plus sign.
CREATE OR REPLACE FUNCTION public.clube_auth_user_by_phone(p_phone text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT CASE WHEN count(*) = 1 THEN (array_agg(u.id))[1] END
  FROM auth.users AS u
  WHERE p_phone ~ '^[1-9][0-9]{7,14}$'
    AND u.phone = p_phone
    AND u.deleted_at IS NULL
    AND (u.banned_until IS NULL OR u.banned_until <= now());
$function$;

REVOKE ALL ON FUNCTION public.clube_auth_user_by_phone(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.clube_auth_user_by_phone(text) TO service_role;

COMMIT;
