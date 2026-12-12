-- ============================================================================
-- SKM POS 2-in-1 (WuKong) — Atomic Sync, Stock, Schema & Admin-Guard RPC (v44)
-- ----------------------------------------------------------------------------
-- បិទភ្ជាប់កូដនេះក្នុង Supabase -> SQL Editor -> Run តែម្តងគត់
-- មុខងារ៖
--   1. បន្ថែមជួរឈរចាំបាច់លើ pos_products (business_unit, printer_station, riel, custom_id)
--   2. merge_branch_sys_settings_2in1:
--      • បញ្ចូល និងលុបតុ (openTables2in1) តាមលំដាប់ Timestamp (LWW) ដោយ Atomic
--      • បន្ថែមជួរ Cloud Print (អតិបរមា 8 ជួរ / 90s) ដោយមិនជាន់គ្នា
--      • ផ្ទៀងផ្ទាត់ Admin PIN Hash មុនអនុញ្ញាតឱ្យកែ settings / shop_info / table layout
--      • លុប legacy plain-text storePin ចេញដោយស្វ័យប្រវត្តិពេលមាន storePinHash2in1
--   3. adjust_product_stock_atomic: កាត់ ឬសងស្តុកភេសជ្ជៈដោយ Atomic លើ Server
-- ============================================================================

ALTER TABLE IF EXISTS public.pos_products
  ADD COLUMN IF NOT EXISTS business_unit text,
  ADD COLUMN IF NOT EXISTS printer_station text,
  ADD COLUMN IF NOT EXISTS riel numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS custom_id text;

DROP FUNCTION IF EXISTS public.merge_branch_sys_settings_2in1(text, jsonb, text[], jsonb, jsonb, jsonb, jsonb);
DROP FUNCTION IF EXISTS public.merge_branch_sys_settings_2in1(text, jsonb, text[], jsonb, jsonb, jsonb, jsonb, text);

CREATE OR REPLACE FUNCTION public.merge_branch_sys_settings_2in1(
  p_branch_id text,
  p_open_tables_patch jsonb DEFAULT NULL,
  p_deleted_table_ids text[] DEFAULT NULL,
  p_table_layout jsonb DEFAULT NULL,
  p_print_job jsonb DEFAULT NULL,
  p_settings_patch jsonb DEFAULT NULL,
  p_shop_info_patch jsonb DEFAULT NULL,
  p_admin_pin_hash text DEFAULT NULL,
  p_deleted_table_ts jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_cur_sys jsonb := '{}'::jsonb;
  v_cur_info jsonb := '{}'::jsonb;
  v_open_tables jsonb := '{}'::jsonb;
  v_print_queue jsonb := '[]'::jsonb;
  v_now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
  v_stored_pin_hash text := '';
  v_needs_admin boolean := false;
  v_tid text;
  v_entry jsonb;
  v_remote_ts bigint;
  v_local_ts bigint;
BEGIN
  IF p_branch_id IS NULL OR length(trim(p_branch_id)) = 0 THEN
    RAISE EXCEPTION 'Invalid branch_id';
  END IF;

  -- Ensure row exists and lock it for atomic update
  INSERT INTO public.branch_store (branch_id, shop_info, sys_settings, updated_at)
  VALUES (p_branch_id, '{}'::jsonb, '{}'::jsonb, now())
  ON CONFLICT (branch_id) DO NOTHING;

  SELECT COALESCE(sys_settings, '{}'::jsonb), COALESCE(shop_info, '{}'::jsonb)
  INTO v_cur_sys, v_cur_info
  FROM public.branch_store
  WHERE branch_id = p_branch_id
  FOR UPDATE;

  -- Verify admin hash whenever sensitive settings, shop_info, or table layout are modified
  v_stored_pin_hash := COALESCE(v_cur_sys->>'storePinHash2in1', '');
  v_needs_admin := (p_settings_patch IS NOT NULL) OR (p_shop_info_patch IS NOT NULL) OR (p_table_layout IS NOT NULL);
  IF v_needs_admin AND v_stored_pin_hash LIKE 'sha256:%' THEN
    IF COALESCE(p_admin_pin_hash, '') <> v_stored_pin_hash THEN
      RAISE EXCEPTION 'Admin PIN verification failed for branch %', p_branch_id;
    END IF;
  END IF;

  -- 1. Merge settings patch & strip legacy plain-text storePin
  IF p_settings_patch IS NOT NULL AND jsonb_typeof(p_settings_patch) = 'object' THEN
    v_cur_sys := v_cur_sys || p_settings_patch;
    IF COALESCE(v_cur_sys->>'storePinHash2in1', '') LIKE 'sha256:%' THEN
      v_cur_sys := v_cur_sys - 'storePin';
    END IF;
  END IF;

  -- 2. Merge shop_info patch
  IF p_shop_info_patch IS NOT NULL AND jsonb_typeof(p_shop_info_patch) = 'object' THEN
    v_cur_info := v_cur_info || p_shop_info_patch;
  END IF;

  -- 3. Merge table layout
  IF p_table_layout IS NOT NULL AND jsonb_typeof(p_table_layout) = 'array' THEN
    v_cur_sys := jsonb_set(v_cur_sys, '{tableLayout2in1}', p_table_layout, true);
  END IF;

  -- 4. Merge openTables2in1 per table ID using Last-Write-Wins (updatedAt) for BOTH writes and deletes
  IF (p_open_tables_patch IS NOT NULL AND jsonb_typeof(p_open_tables_patch) = 'object')
     OR (p_deleted_table_ids IS NOT NULL AND array_length(p_deleted_table_ids, 1) > 0) THEN
    v_open_tables := CASE
      WHEN jsonb_typeof(v_cur_sys->'openTables2in1') = 'object' THEN v_cur_sys->'openTables2in1'
      ELSE '{}'::jsonb
    END;

    IF p_deleted_table_ids IS NOT NULL THEN
      FOREACH v_tid IN ARRAY p_deleted_table_ids LOOP
        v_remote_ts := COALESCE((v_open_tables->v_tid->>'updatedAt')::bigint, 0);
        v_local_ts := CASE
          WHEN p_deleted_table_ts IS NOT NULL AND jsonb_typeof(p_deleted_table_ts) = 'object' AND (p_deleted_table_ts ? v_tid)
          THEN COALESCE((p_deleted_table_ts->>v_tid)::bigint, v_now_ms)
          ELSE v_now_ms
        END;
        IF v_local_ts >= v_remote_ts THEN
          v_open_tables := v_open_tables - v_tid;
        END IF;
      END LOOP;
    END IF;

    IF p_open_tables_patch IS NOT NULL THEN
      FOR v_tid, v_entry IN SELECT * FROM jsonb_each(p_open_tables_patch) LOOP
        v_remote_ts := COALESCE((v_open_tables->v_tid->>'updatedAt')::bigint, 0);
        v_local_ts := COALESCE((v_entry->>'updatedAt')::bigint, v_now_ms);
        IF v_local_ts >= v_remote_ts THEN
          v_open_tables := jsonb_set(v_open_tables, ARRAY[v_tid], v_entry, true);
        END IF;
      END LOOP;
    END IF;

    v_cur_sys := jsonb_set(v_cur_sys, '{openTables2in1}', v_open_tables, true);
    v_cur_sys := jsonb_set(v_cur_sys, '{openTables2in1Ts}', to_jsonb(v_now_ms), true);
  END IF;

  -- 5. Append cloud print job atomically (keep max 8 fresh jobs within 90 seconds)
  IF p_print_job IS NOT NULL AND jsonb_typeof(p_print_job) = 'object' THEN
    SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb)
    INTO v_print_queue
    FROM (
      SELECT elem
      FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(v_cur_sys->'cloudPrintQueue2in1') = 'array'
             THEN v_cur_sys->'cloudPrintQueue2in1'
             ELSE '[]'::jsonb END
      ) AS elem
      WHERE (elem->>'jobId') IS NOT NULL
        AND (elem->>'jobId') <> COALESCE(p_print_job->>'jobId', '')
        AND (v_now_ms - COALESCE((elem->>'createdAt')::bigint, v_now_ms)) < 90000
      ORDER BY COALESCE((elem->>'createdAt')::bigint, 0) DESC
      LIMIT 7
    ) sub;

    v_print_queue := v_print_queue || jsonb_build_array(p_print_job);
    v_cur_sys := jsonb_set(v_cur_sys, '{cloudPrintQueue2in1}', v_print_queue, true);
    v_cur_sys := jsonb_set(v_cur_sys, '{cloudPrintJob2in1}', p_print_job, true);
  END IF;

  UPDATE public.branch_store
  SET sys_settings = v_cur_sys,
      shop_info = v_cur_info,
      updated_at = now()
  WHERE branch_id = p_branch_id;

  RETURN jsonb_build_object('ok', true, 'ts', v_now_ms);
END;
$$;

CREATE OR REPLACE FUNCTION public.adjust_product_stock_atomic(
  p_branch_id text,
  p_product_id text,
  p_delta integer
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_new_qty integer;
BEGIN
  UPDATE public.pos_products
  SET qty = GREATEST(0, COALESCE(qty, 0) + p_delta),
      updated_at = now()
  WHERE branch_id = p_branch_id
    AND id = p_product_id
  RETURNING qty INTO v_new_qty;

  RETURN COALESCE(v_new_qty, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.merge_branch_sys_settings_2in1(text, jsonb, text[], jsonb, jsonb, jsonb, jsonb, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock_atomic(text, text, integer) TO anon, authenticated;
