CREATE OR REPLACE FUNCTION public.live_get(p_code text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT value::jsonb FROM public.kv
  WHERE upper(btrim(p_code)) ~ '^([23456789A-HJ-NP-Z]{4}|[0-9]{6})$'
    AND key = 'livepub/' || upper(btrim(p_code));
$function$;
