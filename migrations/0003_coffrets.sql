-- Coffrets à la commande et fournées hebdomadaires.
-- La jauge n'est pas une colonne qu'on incrémente à la main :
-- elle est la somme des places des coffrets au statut « reservee »,
-- lue sous verrou (FOR UPDATE) le temps d'écrire.
--
-- Places : un sachet = 1, un bocal, une pièce fraîche ou sous vide = 2.
-- Les plafonds de taille sont les mêmes que dans src/lib/coffrets/rules.ts.

create table if not exists bake_slots (
  id text primary key,
  week_start date not null unique,
  label text not null,
  capacity integer not null check (capacity > 0),
  prep_deadline timestamptz not null,
  note text not null default ''
);

create table if not exists subscriptions (
  id text primary key,
  code text not null unique,
  cadence text not null check (cadence in ('mensuelle', 'bimensuelle')),
  status text not null check (status in ('active', 'pause', 'arretee')),
  size_id text not null,
  lines jsonb not null,
  dog_label text not null default '',
  exclude_nuts boolean not null default false,
  block_honey boolean not null default false,
  next_slot_id text not null references bake_slots (id),
  created_at timestamptz not null default now()
);

create table if not exists box_orders (
  id text primary key,
  code text not null unique,
  idempotency_key text unique,
  cart_hash text not null default '',
  slot_id text not null references bake_slots (id),
  subscription_id text references subscriptions (id),
  size_id text not null,
  lines jsonb not null,
  units integer not null check (units > 0),
  weight_g integer not null check (weight_g >= 0),
  jar_count integer not null check (jar_count >= 0),
  sachet_count integer not null check (sachet_count >= 0),
  total_cents integer not null check (total_cents >= 0),
  dog_label text not null default '',
  exclude_nuts boolean not null default false,
  block_honey boolean not null default false,
  status text not null check (status in ('reservee', 'pause', 'annulee')),
  created_at timestamptz not null default now()
);

create index if not exists box_orders_slot_idx on box_orders (slot_id, status);

-- Recalcule dates de cuisson pour que la démo reste ouverte après un changement de semaine.
-- L'ordre (C puis B puis A) évite le conflit sur week_start unique.
create or replace function ensure_fournees()
returns void
language plpgsql
as $fn$
declare
  v_monday date := date_trunc('week', current_date)::date + 7;
begin
  insert into bake_slots (id, week_start, label, capacity, prep_deadline, note)
  values (
    'slot-1', v_monday, 'Fournée A', 40,
    (v_monday - 1)::timestamp + interval '18 hours',
    'Première cuisson ouverte. Un sachet prend une place, un bocal ou une pièce au frais en prend deux.'
  ) on conflict (id) do nothing;

  insert into bake_slots (id, week_start, label, capacity, prep_deadline, note)
  values (
    'slot-2', v_monday + 7, 'Fournée B', 40,
    (v_monday + 6)::timestamp + interval '18 hours',
    'Cuisson suivante.'
  ) on conflict (id) do nothing;

  insert into bake_slots (id, week_start, label, capacity, prep_deadline, note)
  values (
    'slot-3', v_monday + 14, 'Fournée C', 40,
    (v_monday + 13)::timestamp + interval '18 hours',
    'Cuisson d''après, déjà presque pleine.'
  ) on conflict (id) do nothing;

  update bake_slots set
    week_start = v_monday + 14,
    prep_deadline = (v_monday + 13)::timestamp + interval '18 hours'
  where id = 'slot-3';

  update bake_slots set
    week_start = v_monday + 7,
    prep_deadline = (v_monday + 6)::timestamp + interval '18 hours'
  where id = 'slot-2';

  update bake_slots set
    week_start = v_monday,
    prep_deadline = (v_monday - 1)::timestamp + interval '18 hours'
  where id = 'slot-1';
end;
$fn$;

create or replace function compose_coffret(p_lines jsonb)
returns jsonb
language plpgsql
stable
as $fn$
declare
  v_elem jsonb;
  v_pid text;
  v_qty integer;
  v_name text;
  v_price integer;
  v_weight integer;
  v_pack text;
  v_universe text;
  v_cat text;
  v_nuts boolean;
  v_honey boolean;
  v_place integer;
  v_units integer := 0;
  v_weight_sum integer := 0;
  v_jars integer := 0;
  v_sachets integer := 0;
  v_cents integer := 0;
  v_pieces integer := 0;
  v_human integer := 0;
  v_dog integer := 0;
  v_herb integer := 0;
  v_nut_pieces integer := 0;
  v_honey_dog integer := 0;
  v_seen text[] := '{}';
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Coffret vide';
  end if;
  if jsonb_array_length(p_lines) > 8 then
    raise exception 'Trop de références dans le coffret';
  end if;

  for v_elem in select value from jsonb_array_elements(p_lines)
  loop
    v_pid := v_elem->>'productId';
    v_qty := (v_elem->>'qty')::integer;
    if v_pid is null or v_qty is null or v_qty < 1 or v_qty > 6 then
      raise exception 'Quantité invalide';
    end if;
    if v_pid = any (v_seen) then
      raise exception 'Produit en double dans le coffret';
    end if;
    v_seen := v_seen || v_pid;

    select p.name, p.price_cents, p.weight_g, p.pack, c.universe, c.id, p.contains_nuts, p.contains_honey
      into v_name, v_price, v_weight, v_pack, v_universe, v_cat, v_nuts, v_honey
    from products p
    join categories c on c.id = p.category_id
    where p.id = v_pid;

    if v_name is null then
      raise exception 'Produit inconnu dans le coffret';
    end if;

    v_place := case v_pack when 'bocal' then 2 when 'frais' then 2 when 'sous_vide' then 2 else 1 end;
    v_units := v_units + v_place * v_qty;
    v_weight_sum := v_weight_sum + v_weight * v_qty;
    v_cents := v_cents + v_price * v_qty;
    v_pieces := v_pieces + v_qty;
    if v_pack = 'bocal' then v_jars := v_jars + v_qty; end if;
    if v_pack = 'sachet' then v_sachets := v_sachets + v_qty; end if;
    if v_universe = 'humain' then v_human := v_human + v_qty; else v_dog := v_dog + v_qty; end if;
    if v_cat = 'herbes' then v_herb := v_herb + v_qty; end if;
    if v_nuts then v_nut_pieces := v_nut_pieces + v_qty; end if;
    if v_honey and v_universe = 'chien' then v_honey_dog := v_honey_dog + v_qty; end if;
  end loop;

  return jsonb_build_object(
    'units', v_units,
    'weightG', v_weight_sum,
    'jarCount', v_jars,
    'sachetCount', v_sachets,
    'totalCents', v_cents,
    'pieces', v_pieces,
    'humanPieces', v_human,
    'dogPieces', v_dog,
    'herbPieces', v_herb,
    'nutPieces', v_nut_pieces,
    'honeyDogPieces', v_honey_dog
  );
end;
$fn$;

create or replace function assert_coffret(
  p_size text,
  m jsonb,
  p_exclude_nuts boolean,
  p_block_honey boolean
) returns void
language plpgsql
as $fn$
declare
  v_max_weight integer;
  v_max_jars integer;
  v_min_pieces integer;
  v_max_pieces integer;
  v_human_only boolean := false;
  v_need_herb boolean := false;
  v_need_jar boolean := false;
  v_need_both boolean := false;
begin
  if p_size = 'gouter' then
    v_max_weight := 900; v_max_jars := 1; v_min_pieces := 2; v_max_pieces := 4;
    v_human_only := true;
  elsif p_size = 'decouverte' then
    v_max_weight := 1800; v_max_jars := 3; v_min_pieces := 3; v_max_pieces := 6;
    v_human_only := true; v_need_herb := true; v_need_jar := true;
  elsif p_size = 'duo' then
    v_max_weight := 1600; v_max_jars := 2; v_min_pieces := 3; v_max_pieces := 6;
    v_need_both := true;
  else
    raise exception 'Taille de coffret inconnue';
  end if;

  if (m->>'weightG')::int > v_max_weight then
    raise exception 'Poids maximum dépassé pour ce coffret';
  end if;
  if (m->>'jarCount')::int > v_max_jars then
    raise exception 'Trop de bocaux en verre pour ce coffret';
  end if;
  if (m->>'pieces')::int < v_min_pieces then
    raise exception 'Ce coffret n''est pas assez rempli';
  end if;
  if (m->>'pieces')::int > v_max_pieces then
    raise exception 'Ce coffret contient trop de pièces';
  end if;
  if v_human_only and (m->>'dogPieces')::int > 0 then
    raise exception 'Ce format ne mélange pas les univers';
  end if;
  if v_need_herb and (m->>'herbPieces')::int < 1 then
    raise exception 'La découverte demande au moins une herbe';
  end if;
  if v_need_jar and (m->>'jarCount')::int < 1 then
    raise exception 'La découverte demande au moins un bocal';
  end if;
  if v_need_both and ((m->>'humanPieces')::int < 1 or (m->>'dogPieces')::int < 1) then
    raise exception 'Le duo demande une pièce humaine et une friandise chien';
  end if;
  if coalesce(p_exclude_nuts, false) and (m->>'nutPieces')::int > 0 then
    raise exception 'Ce coffret exclut les fruits à coque';
  end if;
  if coalesce(p_block_honey, false) and (m->>'honeyDogPieces')::int > 0 then
    raise exception 'Le miel est à éviter pour ce chien';
  end if;
end;
$fn$;

create or replace function coffret_payload(p_code text, p_replayed boolean)
returns jsonb
language plpgsql
stable
as $fn$
declare
  v_code text;
  v_sub text;
  v_slot text;
  v_units integer;
  v_used integer;
  v_capacity integer;
begin
  select b.code, s.code, b.slot_id, b.units
    into v_code, v_sub, v_slot, v_units
  from box_orders b
  left join subscriptions s on s.id = b.subscription_id
  where b.code = p_code;

  if v_code is null then
    raise exception 'Coffret introuvable';
  end if;

  select capacity,
         coalesce((select sum(units) from box_orders where slot_id = v_slot and status = 'reservee'), 0)::int
    into v_capacity, v_used
  from bake_slots
  where id = v_slot;

  return jsonb_build_object(
    'code', v_code,
    'replayed', p_replayed,
    'subscriptionCode', v_sub,
    'slotId', v_slot,
    'units', v_units,
    'used', v_used,
    'capacity', v_capacity
  );
end;
$fn$;

create or replace function reserve_coffret(
  p_key text,
  p_slot_id text,
  p_size text,
  p_lines jsonb,
  p_mode text,
  p_dog text,
  p_exclude_nuts boolean,
  p_block_honey boolean
) returns jsonb
language plpgsql
as $fn$
declare
  v_existing_code text;
  v_existing_hash text;
  v_hash text;
  v_metrics jsonb;
  v_units integer;
  v_capacity integer;
  v_deadline timestamptz;
  v_used integer;
  v_code text;
  v_id text;
  v_store jsonb;
  v_sub_id text;
  v_sub_code text;
  v_dog text;
begin
  if p_key is null or length(p_key) < 8 then
    raise exception 'Clé de réservation invalide';
  end if;
  if p_mode not in ('unique', 'mensuelle', 'bimensuelle') then
    raise exception 'Récurrence inconnue';
  end if;

  perform ensure_fournees();

  v_hash := md5(
    coalesce(p_slot_id, '') || '|' || coalesce(p_size, '') || '|' || coalesce(p_mode, '') || '|' ||
    coalesce(p_lines::text, '') || '|' || coalesce(p_dog, '') || '|' ||
    coalesce(p_exclude_nuts, false)::text || '|' || coalesce(p_block_honey, false)::text
  );

  select code, cart_hash into v_existing_code, v_existing_hash
  from box_orders
  where idempotency_key = p_key;

  if v_existing_code is not null then
    if v_existing_hash <> v_hash then
      raise exception 'Cette clé correspond déjà à un autre coffret';
    end if;
    return coffret_payload(v_existing_code, true);
  end if;

  select capacity, prep_deadline
    into v_capacity, v_deadline
  from bake_slots
  where id = p_slot_id
  for update;

  if v_capacity is null then
    raise exception 'Fournée inconnue';
  end if;
  if now() > v_deadline then
    raise exception 'La date limite de préparation est passée pour cette fournée';
  end if;

  v_metrics := compose_coffret(p_lines);
  perform assert_coffret(p_size, v_metrics, p_exclude_nuts, p_block_honey);
  v_units := (v_metrics->>'units')::int;

  select coalesce(sum(units), 0)::int into v_used
  from box_orders
  where slot_id = p_slot_id and status = 'reservee';

  if v_used + v_units > v_capacity then
    raise exception 'Cette fournée n''a plus assez de place';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'productId', value->>'productId',
    'qty', (value->>'qty')::int
  ) order by value->>'productId'), '[]'::jsonb)
    into v_store
  from jsonb_array_elements(p_lines);

  v_dog := btrim(left(coalesce(p_dog, ''), 40));
  v_code := 'CX-' || to_char(current_date, 'YYMMDD') || '-' || upper(substr(md5(p_key || clock_timestamp()::text), 1, 4));
  v_id := 'box_' || substr(md5(v_code), 1, 12);

  insert into box_orders (
    id, code, idempotency_key, cart_hash, slot_id, size_id, lines,
    units, weight_g, jar_count, sachet_count, total_cents,
    dog_label, exclude_nuts, block_honey, status
  ) values (
    v_id, v_code, p_key, v_hash, p_slot_id, p_size, v_store,
    v_units,
    (v_metrics->>'weightG')::int,
    (v_metrics->>'jarCount')::int,
    (v_metrics->>'sachetCount')::int,
    (v_metrics->>'totalCents')::int,
    v_dog,
    coalesce(p_exclude_nuts, false),
    coalesce(p_block_honey, false),
    'reservee'
  );

  if p_mode in ('mensuelle', 'bimensuelle') then
    v_sub_code := 'AB-' || to_char(current_date, 'YYMMDD') || '-' || upper(substr(md5(p_key || 'sub'), 1, 4));
    v_sub_id := 'sub_' || substr(md5(v_sub_code), 1, 12);
    insert into subscriptions (
      id, code, cadence, status, size_id, lines, dog_label, exclude_nuts, block_honey, next_slot_id
    ) values (
      v_sub_id, v_sub_code, p_mode, 'active', p_size, v_store, v_dog,
      coalesce(p_exclude_nuts, false), coalesce(p_block_honey, false), p_slot_id
    );
    update box_orders set subscription_id = v_sub_id where id = v_id;
  end if;

  return coffret_payload(v_code, false);
end;
$fn$;

create or replace function mutate_abonnement(
  p_code text,
  p_action text,
  p_from text,
  p_to text
) returns jsonb
language plpgsql
as $fn$
declare
  v_sub subscriptions%rowtype;
  v_box box_orders%rowtype;
  v_deadline timestamptz;
  v_capacity integer;
  v_used integer;
  v_lines jsonb;
  v_metrics jsonb;
  v_qty integer;
  v_found boolean := false;
begin
  if p_action not in ('pause', 'reprendre', 'echanger') then
    raise exception 'Action inconnue';
  end if;

  perform ensure_fournees();

  select * into v_sub from subscriptions where code = p_code for update;
  if v_sub.id is null then
    raise exception 'Abonnement introuvable';
  end if;
  if v_sub.status = 'arretee' then
    raise exception 'Cet abonnement est arrêté';
  end if;

  select prep_deadline, capacity into v_deadline, v_capacity
  from bake_slots where id = v_sub.next_slot_id for update;

  if v_deadline is null then
    raise exception 'Fournée de l''abonnement introuvable';
  end if;
  if now() > v_deadline then
    raise exception 'La date limite de préparation est passée';
  end if;

  select * into v_box
  from box_orders
  where subscription_id = v_sub.id and slot_id = v_sub.next_slot_id
  order by created_at desc
  limit 1
  for update;

  if v_box.id is null then
    raise exception 'Aucun coffret à modifier pour cet abonnement';
  end if;

  if p_action = 'pause' then
    update subscriptions set status = 'pause' where id = v_sub.id;
    update box_orders set status = 'pause' where id = v_box.id;
  elsif p_action = 'reprendre' then
    select coalesce(sum(units), 0)::int into v_used
    from box_orders
    where slot_id = v_sub.next_slot_id and status = 'reservee' and id <> v_box.id;

    if v_used + v_box.units > v_capacity then
      raise exception 'Cette fournée n''a plus assez de place pour reprendre l''abonnement';
    end if;
    update subscriptions set status = 'active' where id = v_sub.id;
    update box_orders set status = 'reservee' where id = v_box.id;
  else
    if p_from is null or p_to is null or p_from = '' or p_to = '' then
      raise exception 'Indiquer le parfum à remplacer';
    end if;
    if p_from = p_to then
      raise exception 'Choisir un autre parfum';
    end if;

    select coalesce(jsonb_agg(jsonb_build_object('productId', product_id, 'qty', qty) order by product_id), '[]'::jsonb)
      into v_lines
    from (
      select
        case when elem->>'productId' = p_from then p_to else elem->>'productId' end as product_id,
        (elem->>'qty')::int as qty
      from jsonb_array_elements(v_sub.lines) elem
    ) swapped;

    select exists(
      select 1 from jsonb_array_elements(v_sub.lines) elem where elem->>'productId' = p_from
    ) into v_found;
    if not v_found then
      raise exception 'Ce parfum n''est pas dans l''abonnement';
    end if;

    select exists(
      select 1 from jsonb_array_elements(v_sub.lines) elem where elem->>'productId' = p_to
    ) into v_found;
    if v_found then
      raise exception 'Ce parfum est déjà dans le coffret';
    end if;

    select sum((elem->>'qty')::int) into v_qty
    from jsonb_array_elements(v_lines) elem
    where elem->>'productId' = p_to;
    if v_qty is null then
      raise exception 'Échange impossible';
    end if;

    v_metrics := compose_coffret(v_lines);
    perform assert_coffret(v_sub.size_id, v_metrics, v_sub.exclude_nuts, v_sub.block_honey);

    select coalesce(sum(units), 0)::int into v_used
    from box_orders
    where slot_id = v_sub.next_slot_id and status = 'reservee' and id <> v_box.id;

    if v_box.status = 'reservee' and v_used + (v_metrics->>'units')::int > v_capacity then
      raise exception 'Cette fournée n''a plus assez de place pour cet échange';
    end if;

    update subscriptions set lines = v_lines where id = v_sub.id;
    update box_orders set
      lines = v_lines,
      units = (v_metrics->>'units')::int,
      weight_g = (v_metrics->>'weightG')::int,
      jar_count = (v_metrics->>'jarCount')::int,
      sachet_count = (v_metrics->>'sachetCount')::int,
      total_cents = (v_metrics->>'totalCents')::int
    where id = v_box.id;
  end if;

  select coalesce(sum(units), 0)::int into v_used
  from box_orders
  where slot_id = v_sub.next_slot_id and status = 'reservee';

  return jsonb_build_object(
    'code', p_code,
    'slotId', v_sub.next_slot_id,
    'used', v_used,
    'capacity', v_capacity
  );
end;
$fn$;

-- Créneaux de départ. ensure_fournees() les recale ensuite sur les prochaines semaines.
insert into bake_slots (id, week_start, label, capacity, prep_deadline, note)
values
  ('slot-1', date_trunc('week', current_date)::date + 7, 'Fournée A', 40,
   (date_trunc('week', current_date)::date + 6)::timestamp + interval '18 hours',
   'Première cuisson ouverte. Un sachet prend une place, un bocal ou une pièce au frais en prend deux.'),
  ('slot-2', date_trunc('week', current_date)::date + 14, 'Fournée B', 40,
   (date_trunc('week', current_date)::date + 13)::timestamp + interval '18 hours',
   'Cuisson suivante.'),
  ('slot-3', date_trunc('week', current_date)::date + 21, 'Fournée C', 40,
   (date_trunc('week', current_date)::date + 20)::timestamp + interval '18 hours',
   'Cuisson d''après, déjà presque pleine.')
on conflict (id) do nothing;

insert into subscriptions (
  id, code, cadence, status, size_id, lines, dog_label, exclude_nuts, block_honey, next_slot_id
) values
  ('sub-seed-01', 'AB-FRAISE', 'mensuelle', 'active', 'decouverte',
   '[{"productId":"confiture-fraise","qty":1},{"productId":"sables-confiture","qty":1},{"productId":"tisane-sauge","qty":1}]'::jsonb,
   '', true, false, 'slot-2'),
  ('sub-seed-02', 'AB-NOUGAT', 'bimensuelle', 'active', 'duo',
   '[{"productId":"biscuits-calcium","qty":1},{"productId":"cookies-beurre","qty":1},{"productId":"granola-noix","qty":1}]'::jsonb,
   'Nougat', false, false, 'slot-2'),
  ('sub-seed-03', 'AB-PAUSE', 'mensuelle', 'pause', 'gouter',
   '[{"productId":"cookies-beurre","qty":1},{"productId":"rochers-coco","qty":1}]'::jsonb,
   '', false, false, 'slot-2')
on conflict (id) do nothing;

insert into box_orders (
  id, code, idempotency_key, cart_hash, slot_id, subscription_id, size_id, lines,
  units, weight_g, jar_count, sachet_count, total_cents,
  dog_label, exclude_nuts, block_honey, status
) values
  -- Fournée A : 24 / 40 places — Marhuľový Kvet
  ('box-a1', 'CX-A1', 'seed-box-a1', 'seed', 'slot-1', null, 'decouverte',
   '[{"productId":"confiture-fraise","qty":1},{"productId":"cookies-beurre","qty":1},{"productId":"sables-confiture","qty":1},{"productId":"tisane-sauge","qty":1}]'::jsonb,
   5, 580, 1, 3, 2770, '', true, false, 'reservee'),
  ('box-a2', 'CX-A2', 'seed-box-a2', 'seed', 'slot-1', null, 'gouter',
   '[{"productId":"cookies-beurre","qty":1},{"productId":"rochers-coco","qty":1}]'::jsonb,
   2, 300, 0, 2, 1280, '', false, false, 'reservee'),
  ('box-a3', 'CX-A3', 'seed-box-a3', 'seed', 'slot-1', null, 'duo',
   '[{"productId":"biscuits-boeuf","qty":1},{"productId":"biscuits-calcium","qty":1},{"productId":"compote-abricot","qty":1}]'::jsonb,
   5, 680, 1, 1, 2010, 'Nougat', false, false, 'reservee'),
  ('box-a4', 'CX-A4', 'seed-box-a4', 'seed', 'slot-1', null, 'decouverte',
   '[{"productId":"granola-cacao","qty":1},{"productId":"poires-sirop","qty":1},{"productId":"thym-jardin","qty":1},{"productId":"tisane-sauge","qty":1}]'::jsonb,
   5, 765, 1, 3, 2520, '', true, false, 'reservee'),
  ('box-a5', 'CX-A5', 'seed-box-a5', 'seed', 'slot-1', null, 'gouter',
   '[{"productId":"rochers-coco","qty":1},{"productId":"sables-confiture","qty":2}]'::jsonb,
   3, 460, 0, 3, 1980, '', false, false, 'reservee'),
  ('box-a6', 'CX-A6', 'seed-box-a6', 'seed', 'slot-1', null, 'duo',
   '[{"productId":"agneau-vide","qty":1},{"productId":"granola-noix","qty":1},{"productId":"thym-jardin","qty":1}]'::jsonb,
   4, 485, 0, 2, 2180, 'Nougat', false, false, 'reservee'),
  -- Fournée B : 14 / 40 places — Machová (la pause ne compte pas)
  ('box-b1', 'CX-B1', 'seed-box-b1', 'seed', 'slot-2', 'sub-seed-01', 'decouverte',
   '[{"productId":"confiture-fraise","qty":1},{"productId":"sables-confiture","qty":1},{"productId":"tisane-sauge","qty":1}]'::jsonb,
   4, 420, 1, 2, 2110, '', true, false, 'reservee'),
  ('box-b2', 'CX-B2', 'seed-box-b2', 'seed', 'slot-2', 'sub-seed-02', 'duo',
   '[{"productId":"biscuits-calcium","qty":1},{"productId":"cookies-beurre","qty":1},{"productId":"granola-noix","qty":1}]'::jsonb,
   3, 610, 0, 3, 2070, 'Nougat', false, false, 'reservee'),
  ('box-b3', 'CX-B3', 'seed-box-b3', 'seed', 'slot-2', null, 'gouter',
   '[{"productId":"cookies-beurre","qty":1},{"productId":"sables-confiture","qty":1}]'::jsonb,
   2, 320, 0, 2, 1340, '', false, false, 'reservee'),
  ('box-b4', 'CX-B4', 'seed-box-b4', 'seed', 'slot-2', null, 'decouverte',
   '[{"productId":"compote-abricot","qty":1},{"productId":"rochers-coco","qty":1},{"productId":"sables-confiture","qty":1},{"productId":"thym-jardin","qty":1}]'::jsonb,
   5, 675, 1, 3, 2360, '', true, false, 'reservee'),
  ('box-b5', 'CX-B5', 'seed-box-b5', 'seed', 'slot-2', 'sub-seed-03', 'gouter',
   '[{"productId":"cookies-beurre","qty":1},{"productId":"rochers-coco","qty":1}]'::jsonb,
   2, 300, 0, 2, 1280, '', false, false, 'pause'),
  -- Fournée C : 37 / 40 places — Lesná Jahoda
  ('box-c1', 'CX-C1', 'seed-box-c1', 'seed', 'slot-3', null, 'decouverte',
   '[{"productId":"confiture-fraise","qty":1},{"productId":"cookies-beurre","qty":1},{"productId":"sables-confiture","qty":1},{"productId":"tisane-sauge","qty":1}]'::jsonb,
   5, 580, 1, 3, 2770, '', true, false, 'reservee'),
  ('box-c2', 'CX-C2', 'seed-box-c2', 'seed', 'slot-3', null, 'decouverte',
   '[{"productId":"compote-abricot","qty":1},{"productId":"granola-cacao","qty":1},{"productId":"rochers-coco","qty":1},{"productId":"thym-jardin","qty":1}]'::jsonb,
   5, 815, 1, 3, 2520, '', true, false, 'reservee'),
  ('box-c3', 'CX-C3', 'seed-box-c3', 'seed', 'slot-3', null, 'decouverte',
   '[{"productId":"cookies-beurre","qty":1},{"productId":"poires-sirop","qty":1},{"productId":"sables-confiture","qty":1},{"productId":"tisane-sauge","qty":1}]'::jsonb,
   5, 760, 1, 3, 2600, '', true, false, 'reservee'),
  ('box-c4', 'CX-C4', 'seed-box-c4', 'seed', 'slot-3', null, 'duo',
   '[{"productId":"biscuits-boeuf","qty":1},{"productId":"biscuits-calcium","qty":1},{"productId":"compote-abricot","qty":1}]'::jsonb,
   5, 680, 1, 1, 2010, 'Moka', false, false, 'reservee'),
  ('box-c5', 'CX-C5', 'seed-box-c5', 'seed', 'slot-3', null, 'duo',
   '[{"productId":"agneau-vide","qty":1},{"productId":"biscuits-calcium","qty":1},{"productId":"confiture-fraise","qty":1}]'::jsonb,
   5, 530, 1, 1, 2420, 'Nougat', false, false, 'reservee'),
  ('box-c6', 'CX-C6', 'seed-box-c6', 'seed', 'slot-3', null, 'gouter',
   '[{"productId":"cookies-beurre","qty":1},{"productId":"rochers-coco","qty":1}]'::jsonb,
   2, 300, 0, 2, 1280, '', false, false, 'reservee'),
  ('box-c7', 'CX-C7', 'seed-box-c7', 'seed', 'slot-3', null, 'gouter',
   '[{"productId":"cookies-beurre","qty":1},{"productId":"sables-confiture","qty":2}]'::jsonb,
   3, 480, 0, 3, 2020, '', false, false, 'reservee'),
  ('box-c8', 'CX-C8', 'seed-box-c8', 'seed', 'slot-3', null, 'decouverte',
   '[{"productId":"confiture-figue-noix","qty":1},{"productId":"granola-noix","qty":1},{"productId":"thym-jardin","qty":1},{"productId":"tisane-sauge","qty":1}]'::jsonb,
   5, 585, 1, 3, 2760, '', false, false, 'reservee'),
  ('box-c9', 'CX-C9', 'seed-box-c9', 'seed', 'slot-3', null, 'gouter',
   '[{"productId":"cookies-beurre","qty":1},{"productId":"sables-confiture","qty":1}]'::jsonb,
   2, 320, 0, 2, 1340, '', false, false, 'reservee')
on conflict (id) do nothing;
