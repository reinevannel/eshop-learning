-- Double Univers — schéma atelier.
-- Équivalent d'un schema.prisma : une seule source, appliquée telle quelle.
-- Deux stocks distincts :
--   * ingredients.stock_g : matière encore crue, pour les prochaines fournées
--   * lots.qty_left       : pièces déjà fabriquées, seules vendables

create table if not exists categories (
  id text primary key,
  name text not null,
  universe text not null check (universe in ('humain', 'chien')),
  blurb text not null,
  sort integer not null
);

create table if not exists products (
  id text primary key,
  category_id text not null references categories (id),
  name text not null,
  summary text not null,
  story text not null,
  price_cents integer not null check (price_cents > 0),
  weight_g integer not null check (weight_g > 0),
  pack text not null check (pack in ('bocal', 'sachet', 'frais', 'sous_vide')),
  contains_nuts boolean not null,
  line text not null check (line in ('dediee', 'partagee')),
  contains_coconut boolean not null,
  contains_honey boolean not null,
  contains_egg boolean not null,
  contains_meat boolean not null,
  limited boolean not null default false,
  image text not null,
  crop text not null check (crop in ('center', 'left', 'right', 'top', 'bottom'))
);

create table if not exists ingredients (
  id text primary key,
  name text not null,
  stock_g integer not null check (stock_g >= 0 and stock_g <= 20000),
  note text not null default ''
);

create table if not exists recipe_lines (
  product_id text not null references products (id),
  ingredient_id text not null references ingredients (id),
  grams integer not null check (grams > 0),
  role text not null,
  primary key (product_id, ingredient_id)
);

create table if not exists lots (
  id text primary key,
  product_id text not null references products (id),
  code text not null unique,
  made_on date not null,
  best_before date not null,
  date_kind text not null check (date_kind in ('ddm', 'dlc')),
  qty_initial integer not null check (qty_initial >= 0),
  qty_left integer not null check (qty_left >= 0),
  note text not null default '',
  check (best_before >= made_on),
  check (qty_left <= qty_initial)
);

create index if not exists lots_product_date_idx on lots (product_id, best_before);

create table if not exists orders (
  id text primary key,
  code text not null unique,
  idempotency_key text not null unique,
  cart_hash text not null,
  total_cents integer not null check (total_cents >= 0),
  packaging jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists order_lines (
  id integer generated always as identity primary key,
  order_id text not null references orders (id),
  product_id text not null,
  product_name text not null,
  lot_code text not null,
  qty integer not null check (qty > 0),
  unit_cents integer not null check (unit_cents > 0),
  universe text not null,
  pack text not null
);

-- place_order est l'endroit où un webhook Stripe idempotent viendrait écrire.
-- La clé (event.id chez Stripe) garantit qu'un double envoi ne reprend pas les lots.
create or replace function place_order(
  p_key text,
  p_hash text,
  p_lines jsonb,
  p_packaging jsonb
) returns jsonb
language plpgsql
as $fn$
declare
  v_existing_id text;
  v_existing_code text;
  v_existing_hash text;
  v_existing_total integer;
  v_existing_pack jsonb;
  v_existing_at text;
  v_order_id text;
  v_code text;
  v_total integer := 0;
  v_elem jsonb;
  v_pid text;
  v_qty integer;
  v_need integer;
  v_take integer;
  v_name text;
  v_price integer;
  v_pack text;
  v_universe text;
  v_lot_id text;
  v_lot_code text;
  v_lot_left integer;
  v_alloc jsonb := '[]'::jsonb;
  v_lines jsonb;
begin
  if p_key is null or length(p_key) < 8 then
    raise exception 'Clé de commande invalide';
  end if;

  select o.id, o.code, o.cart_hash, o.total_cents, o.packaging,
         to_char(o.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    into v_existing_id, v_existing_code, v_existing_hash, v_existing_total, v_existing_pack, v_existing_at
  from orders o
  where o.idempotency_key = p_key;

  if v_existing_id is not null then
    if v_existing_hash <> p_hash then
      raise exception 'Cette clé correspond déjà à un autre panier';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object(
      'productId', l.product_id,
      'name', l.product_name,
      'lotCode', l.lot_code,
      'qty', l.qty,
      'unitCents', l.unit_cents,
      'universe', l.universe,
      'pack', l.pack
    ) order by l.id), '[]'::jsonb)
      into v_lines
    from order_lines l
    where l.order_id = v_existing_id;
    return jsonb_build_object(
      'code', v_existing_code,
      'replayed', true,
      'totalCents', v_existing_total,
      'packaging', v_existing_pack,
      'createdAt', v_existing_at,
      'lines', v_lines
    );
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Panier vide';
  end if;

  for v_elem in select value from jsonb_array_elements(p_lines)
  loop
    v_pid := v_elem->>'productId';
    v_qty := (v_elem->>'qty')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 24 then
      raise exception 'Quantité invalide';
    end if;

    select p.name, p.price_cents, p.pack, c.universe
      into v_name, v_price, v_pack, v_universe
    from products p
    join categories c on c.id = p.category_id
    where p.id = v_pid;

    if v_name is null then
      raise exception 'Produit inconnu dans le panier';
    end if;

    v_need := v_qty;
    for v_lot_id, v_lot_code, v_lot_left in
      select id, code, qty_left
      from lots
      where product_id = v_pid and qty_left > 0
      order by best_before, made_on, code
      for update
    loop
      exit when v_need = 0;
      v_take := least(v_lot_left, v_need);
      update lots set qty_left = qty_left - v_take where id = v_lot_id;
      v_alloc := v_alloc || jsonb_build_array(jsonb_build_object(
        'productId', v_pid,
        'name', v_name,
        'lotCode', v_lot_code,
        'qty', v_take,
        'unitCents', v_price,
        'universe', v_universe,
        'pack', v_pack
      ));
      v_total := v_total + v_take * v_price;
      v_need := v_need - v_take;
    end loop;

    if v_need > 0 then
      raise exception 'Rupture de fournée pour %', v_name;
    end if;
  end loop;

  v_order_id := 'ord_' || substr(md5(p_key || clock_timestamp()::text), 1, 16);
  v_code := 'DU-' || upper(substr(md5(v_order_id || random()::text), 1, 6));

  insert into orders (id, code, idempotency_key, cart_hash, total_cents, packaging)
  values (v_order_id, v_code, p_key, p_hash, v_total, coalesce(p_packaging, '[]'::jsonb));

  insert into order_lines (order_id, product_id, product_name, lot_code, qty, unit_cents, universe, pack)
  select v_order_id,
         x->>'productId',
         x->>'name',
         x->>'lotCode',
         (x->>'qty')::integer,
         (x->>'unitCents')::integer,
         x->>'universe',
         x->>'pack'
  from jsonb_array_elements(v_alloc) as x;

  return jsonb_build_object(
    'code', v_code,
    'replayed', false,
    'totalCents', v_total,
    'packaging', coalesce(p_packaging, '[]'::jsonb),
    'createdAt', to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'lines', v_alloc
  );
exception
  when unique_violation then
    select o.id, o.code, o.cart_hash, o.total_cents, o.packaging,
           to_char(o.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      into v_existing_id, v_existing_code, v_existing_hash, v_existing_total, v_existing_pack, v_existing_at
    from orders o
    where o.idempotency_key = p_key;
    if v_existing_id is null then
      raise;
    end if;
    if v_existing_hash <> p_hash then
      raise exception 'Cette clé correspond déjà à un autre panier';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object(
      'productId', l.product_id,
      'name', l.product_name,
      'lotCode', l.lot_code,
      'qty', l.qty,
      'unitCents', l.unit_cents,
      'universe', l.universe,
      'pack', l.pack
    ) order by l.id), '[]'::jsonb)
      into v_lines
    from order_lines l
    where l.order_id = v_existing_id;
    return jsonb_build_object(
      'code', v_existing_code,
      'replayed', true,
      'totalCents', v_existing_total,
      'packaging', v_existing_pack,
      'createdAt', v_existing_at,
      'lines', v_lines
    );
end;
$fn$;

create or replace function launch_batch(
  p_product text,
  p_qty integer,
  p_made date,
  p_best date,
  p_kind text,
  p_note text
) returns jsonb
language plpgsql
as $fn$
declare
  v_name text;
  v_meat boolean;
  v_code text;
  v_id text;
  r record;
  v_lines integer := 0;
begin
  if p_qty is null or p_qty < 1 or p_qty > 80 then
    raise exception 'Quantité de fournée invalide';
  end if;
  if p_best < p_made then
    raise exception 'La date limite est avant le jour de fabrication';
  end if;
  if p_kind not in ('ddm', 'dlc') then
    raise exception 'Indiquer une DDM ou une DLC';
  end if;

  select name, contains_meat into v_name, v_meat from products where id = p_product;
  if v_name is null then
    raise exception 'Recette inconnue';
  end if;
  if v_meat and p_kind <> 'dlc' then
    raise exception 'Les recettes à la viande prennent une DLC, pas une DDM';
  end if;

  perform 1
  from ingredients i
  join recipe_lines rl on rl.ingredient_id = i.id
  where rl.product_id = p_product
  for update of i;

  if not found then
    raise exception 'Cette recette n''a aucune ligne d''ingrédient';
  end if;

  for r in
    select i.name, i.stock_g, rl.grams
    from recipe_lines rl
    join ingredients i on i.id = rl.ingredient_id
    where rl.product_id = p_product
  loop
    v_lines := v_lines + 1;
    if r.grams * p_qty > r.stock_g then
      raise exception 'Pas assez de % : il faut % g, il en reste % g', r.name, r.grams * p_qty, r.stock_g;
    end if;
  end loop;

  if v_lines = 0 then
    raise exception 'Cette recette n''a aucune ligne d''ingrédient';
  end if;

  update ingredients i
  set stock_g = i.stock_g - rl.grams * p_qty
  from recipe_lines rl
  where rl.product_id = p_product and rl.ingredient_id = i.id;

  v_code := 'DU-' || to_char(p_made, 'YYMMDD') || '-' || upper(substr(md5(p_product || clock_timestamp()::text || random()::text), 1, 4));
  v_id := 'lot_' || substr(md5(v_code), 1, 12);

  insert into lots (id, product_id, code, made_on, best_before, date_kind, qty_initial, qty_left, note)
  values (v_id, p_product, v_code, p_made, p_best, p_kind, p_qty, p_qty, left(coalesce(p_note, ''), 280));

  return jsonb_build_object('code', v_code, 'product', v_name, 'qty', p_qty);
end;
$fn$;

insert into categories (id, name, universe, blurb, sort) values
('epicerie', 'Épicerie sucrée', 'humain', 'Confitures, compotes et fruits au sirop, mis en bocaux le jour de la cuisson.', 1),
('herbes', 'Plantes & herbes', 'humain', 'Cueillettes séchées à l''ombre, en sachets.', 2),
('patisserie', 'Pâtisseries sèches', 'humain', 'Sablés, rochers, cookies, cornes et granolas. C''est ici que le filtre noix change tout.', 3),
('chien', 'Friandises chien', 'chien', 'Biscuits calcium et recettes salées. Jamais dans le même colis que l''épicerie.', 4)
on conflict (id) do nothing;

insert into ingredients (id, name, stock_g, note) values
('fraise', 'Fraises', 1800, 'Fruit des confitures et cœur des sablés.'),
('sucre', 'Sucre', 9000, 'Cuisson des bocaux et des pâtes sèches.'),
('abricot', 'Abricots', 2000, 'Compote peu sucrée.'),
('poire', 'Poires', 2000, 'Fruits au sirop.'),
('figue', 'Figues', 1200, 'Base de la confiture figue et noix.'),
('noix', 'Cerneaux de noix', 520, 'Fruit à coque. Toute recette qui en contient est marquée Avec noix.'),
('coco', 'Noix de coco râpée', 2200, 'Pas un fruit à coque au sens du règlement. Toujours déclarée à part.'),
('cacao', 'Cacao', 800, 'Granola sans cerneaux ni pâte de noisette.'),
('cranberry', 'Canneberges séchées', 50, 'Stock volontairement bas : il limite le granola cacao à une fournée d''une pièce.'),
('sauge', 'Sauge séchée', 400, 'Feuilles séchées à l''ombre.'),
('thym', 'Thym séché', 380, 'Brins du jardin, aussi dans les recettes salées du chien.'),
('tilleul', 'Tilleul', 300, 'Bractées, pour adoucir la sauge.'),
('farine', 'Farine', 7000, 'Pâtes des biscuits et des pâtisseries.'),
('beurre', 'Beurre', 2800, 'Sablage des pâtes sèches.'),
('miel', 'Miel', 640, 'Dosage léger. Dans le biscuit du chien : 4 g par sachet, pour parfumer.'),
('blanc', 'Blanc d''œuf', 800, 'Liant. La DDM des biscuits suppose une cuisson à cœur.'),
('coquille', 'Poudre de coquilles d''œufs', 360, 'Coquilles lavées, séchées, tamisées. C''est le calcium de la recette chien.'),
('boeuf', 'Bœuf cuit', 1600, 'Viande déjà cuite. Déclenche une DLC et le colis isotherme.'),
('agneau', 'Agneau cuit', 900, 'Viande cuite mise sous vide. Le sous-vide ne dispense pas du frais.'),
('avoine', 'Flocons d''avoine', 2500, 'Base des deux granolas.')
on conflict (id) do nothing;

insert into products (
  id, category_id, name, summary, story, price_cents, weight_g, pack,
  contains_nuts, line, contains_coconut, contains_honey, contains_egg, contains_meat,
  limited, image, crop
) values
('confiture-fraise', 'epicerie', 'Confiture de fraise des bois',
 'Cuisson courte, pot de saison.',
 $d$Fraises des bois cuites juste assez pour garder le parfum. Fournée de saison, sur une ligne dédiée sans fruits à coque.$d$,
 890, 220, 'bocal', false, 'dediee', false, false, false, false, true,
 '/photos/botanique-fraise.jpg', 'center'),
('compote-abricot', 'epicerie', 'Compote d''abricot du verger',
 'Peu sucrée, texture écrasée.',
 $d$Abricots écrasés, juste assez de sucre pour les tenir. Un bocal de goûter, pas une confiture ferme.$d$,
 640, 350, 'bocal', false, 'dediee', false, false, false, false, false,
 '/photos/bocaux.jpg', 'center'),
('poires-sirop', 'epicerie', 'Poires au sirop léger',
 'Fruits fermes, verre à caler.',
 $d$Poires gardées fermes dans un sirop clair. Le verre voyage dans un berceau, jamais sous un autre pot.$d$,
 720, 400, 'bocal', false, 'dediee', false, false, false, false, false,
 '/photos/bocaux.jpg', 'left'),
('confiture-figue-noix', 'epicerie', 'Confiture figue & noix',
 'Cerneaux ajoutés en fin de cuisson.',
 $d$La noix est dans la recette, pas seulement dans la pièce. Le filtre « avec noix » doit l'attraper, même sur une ligne qui lui est réservée.$d$,
 980, 220, 'bocal', true, 'dediee', false, false, false, false, true,
 '/photos/hero.jpg', 'center'),
('tisane-sauge', 'herbes', 'Tisane sauge & tilleul',
 'Feuilles et bractées séchées à l''ombre.',
 $d$Sauge du jardin et tilleul, en sachet sec. Aucun fruit à coque sur cette ligne.$d$,
 540, 40, 'sachet', false, 'dediee', false, false, false, false, false,
 '/photos/herbes.jpg', 'center'),
('thym-jardin', 'herbes', 'Thym du jardin',
 'Brins effeuillés après séchage.',
 $d$Le même thym passe dans la tisane et, en toute petite dose, dans les biscuits salés du chien. Les stocks, eux, sont communs.$d$,
 420, 25, 'sachet', false, 'dediee', false, false, false, false, false,
 '/photos/herbes.jpg', 'right'),
('sables-confiture', 'patisserie', 'Sablés à la confiture',
 'Sans noix dans la pâte. Atelier partagé.',
 $d$La recette ne contient pas de fruit à coque. Elle est pourtant préparée dans la même pièce que les cornes aux noix : traces possibles. C'est le cas « sans noix + atelier partagé ».$d$,
 680, 160, 'sachet', false, 'partagee', false, false, false, false, false,
 '/photos/patisseries.jpg', 'left'),
('rochers-coco', 'patisserie', 'Rochers à la noix de coco',
 'Coco et blanc d''œuf, sans fruit à coque.',
 $d$La noix de coco n'est pas un fruit à coque, et elle est quand même écrite en clair. Blanc d'œuf battu, cuit à cœur. Ligne dédiée.$d$,
 620, 140, 'sachet', false, 'dediee', true, false, true, false, false,
 '/photos/patisseries.jpg', 'top'),
('cookies-beurre', 'patisserie', 'Cookies au beurre',
 'Pâte sablée, même atelier que les sablés.',
 $d$Beurre, farine, sucre. Pas de noix dans la pâte, mais le four est celui de l'atelier partagé : le filtre « ligne » reste obligatoire.$d$,
 660, 160, 'sachet', false, 'partagee', false, false, false, false, false,
 '/photos/patisseries.jpg', 'left'),
('cornes-noix', 'patisserie', 'Cornes aux noix',
 'Cerneaux dans la pâte. Fournée épuisée.',
 $d$Les cornes portent des noix dans la masse et en surface, et elles passent dans l'atelier partagé. La fournée en rayon est terminée : l'atelier peut en relancer une si les cerneaux suffisent.$d$,
 760, 180, 'sachet', true, 'partagee', false, false, false, false, false,
 '/photos/patisseries.jpg', 'center'),
('granola-noix', 'patisserie', 'Granola noix & coco',
 'Flocons, cerneaux, coco, pointe de miel.',
 $d$Le granola « avec noix ». La coco est en plus des cerneaux, pas à la place. Ligne dédiée aux fruits à coque.$d$,
 820, 300, 'sachet', true, 'dediee', true, true, false, false, false,
 '/photos/patisseries.jpg', 'bottom'),
('granola-cacao', 'patisserie', 'Granola cacao, coco & cranberries',
 'Sans fruit à coque, ligne dédiée.',
 $d$Le contraste volontaire : cacao, coco, canneberges, aucun cerneau. Ligne dédiée, nettoyage consigné avant cuisson. La coco reste déclarée.$d$,
 840, 300, 'sachet', false, 'dediee', true, true, false, false, false,
 '/photos/granola-cacao.jpg', 'center'),
('biscuits-calcium', 'chien', 'Biscuits calcium, coco & miel',
 'Coquilles d''œufs, blanc, pointe de miel.',
 $d$Friandise maison, pas un aliment complet. La poudre de coquilles tamisée est le calcium de la pâte (8 g par sachet). Le miel est une pointe : 4 g, pour lier le parfum, pas pour sucrer.$d$,
 590, 150, 'sachet', false, 'dediee', true, true, true, false, false,
 '/photos/biscuits-chien.jpg', 'center'),
('biscuits-boeuf', 'chien', 'Biscuits salés au bœuf',
 'Viande cuite et thym. DLC courte.',
 $d$Bœuf déjà cuit, haché dans la pâte. La date qui compte est une DLC, et le colis est isotherme : jamais avec les bocaux, jamais avec les sachets secs.$d$,
 780, 180, 'frais', false, 'dediee', false, false, false, true, false,
 '/photos/viande.jpg', 'center'),
('agneau-vide', 'chien', 'Bouchées d''agneau sous vide',
 'Sous vide, et quand même au frais.',
 $d$Le sous-vide protège, il ne transforme pas la viande en produit sec. DLC courte, pain de froid, colis à part de l'épicerie humaine.$d$,
 940, 160, 'sous_vide', false, 'dediee', false, false, false, true, false,
 '/photos/viande.jpg', 'right')
on conflict (id) do nothing;

insert into recipe_lines (product_id, ingredient_id, grams, role) values
('confiture-fraise', 'fraise', 140, 'Fruit de la cuisson, mis en pot chaud.'),
('confiture-fraise', 'sucre', 80, 'Tient la confiture.'),
('compote-abricot', 'abricot', 220, 'Fruit écrasé, texture de compote.'),
('compote-abricot', 'sucre', 40, 'Juste assez pour tenir l''abricot.'),
('poires-sirop', 'poire', 250, 'Poires fermes, au sirop léger.'),
('poires-sirop', 'sucre', 50, 'Sirop de couverture.'),
('confiture-figue-noix', 'figue', 110, 'Base de la confiture.'),
('confiture-figue-noix', 'noix', 40, 'Cerneaux ajoutés en fin de cuisson. Fruit à coque dans la recette.'),
('confiture-figue-noix', 'sucre', 70, 'Cuisson de la figue.'),
('tisane-sauge', 'sauge', 16, 'Feuilles séchées à l''ombre.'),
('tisane-sauge', 'tilleul', 16, 'Bractées, pour adoucir la sauge.'),
('thym-jardin', 'thym', 22, 'Brins effeuillés après séchage.'),
('sables-confiture', 'farine', 80, 'Pâte sablée.'),
('sables-confiture', 'beurre', 40, 'Sablage au beurre.'),
('sables-confiture', 'sucre', 25, 'Sucre de la pâte.'),
('sables-confiture', 'fraise', 18, 'Cœur de confiture. Pas de noix dans la recette.'),
('rochers-coco', 'coco', 75, 'Noix de coco râpée, déclarée à part des fruits à coque.'),
('rochers-coco', 'sucre', 28, 'Meringue légère.'),
('rochers-coco', 'blanc', 18, 'Blanc d''œuf battu, cuit à cœur.'),
('cookies-beurre', 'farine', 70, 'Pâte du cookie.'),
('cookies-beurre', 'beurre', 48, 'Beurre de la pâte.'),
('cookies-beurre', 'sucre', 32, 'Sucre de la pâte.'),
('cornes-noix', 'farine', 65, 'Pâte des cornes.'),
('cornes-noix', 'beurre', 32, 'Beurre de la pâte.'),
('cornes-noix', 'noix', 48, 'Cerneaux dans la pâte et en surface.'),
('cornes-noix', 'sucre', 20, 'Sucre de la pâte.'),
('granola-noix', 'avoine', 150, 'Base de flocons.'),
('granola-noix', 'noix', 55, 'Cerneaux. Ce granola contient des fruits à coque.'),
('granola-noix', 'coco', 35, 'Coco râpée, en plus des noix.'),
('granola-noix', 'miel', 18, 'Lie les flocons à la cuisson.'),
('granola-cacao', 'avoine', 150, 'Base de flocons.'),
('granola-cacao', 'cacao', 28, 'Cacao, sans pâte de noisette ni cerneaux.'),
('granola-cacao', 'coco', 40, 'Coco râpée, signalée à part.'),
('granola-cacao', 'cranberry', 32, 'Canneberges séchées. Ingrédient souvent limitant.'),
('granola-cacao', 'miel', 12, 'Pointe de miel pour agglutiner, pas pour sucrer fort.'),
('biscuits-calcium', 'farine', 55, 'Pâte des biscuits.'),
('biscuits-calcium', 'coco', 22, 'Coco râpée.'),
('biscuits-calcium', 'blanc', 14, 'Blanc d''œuf : lie la pâte. Cuisson complète exigée pour la DDM.'),
('biscuits-calcium', 'coquille', 8, 'Poudre de coquilles tamisée : c''est elle qui apporte le calcium. 8 g par sachet.'),
('biscuits-calcium', 'miel', 4, 'Pointe de miel, 4 g par sachet, pour parfumer et non pour sucrer.'),
('biscuits-boeuf', 'farine', 45, 'Pâte des biscuits salés.'),
('biscuits-boeuf', 'boeuf', 80, 'Viande cuite. Déclenche la DLC et le colis frais.'),
('biscuits-boeuf', 'thym', 3, 'Herbe séchée.'),
('agneau-vide', 'agneau', 130, 'Viande cuite, sous vide. Reste une denrée à DLC, au frais.'),
('agneau-vide', 'thym', 2, 'Herbe séchée.')
on conflict (product_id, ingredient_id) do nothing;

insert into lots (id, product_id, code, made_on, best_before, date_kind, qty_initial, qty_left, note) values
('lot-fraise', 'confiture-fraise', 'DU-FRA-261204', '2026-12-04', '2027-12-04', 'ddm', 16, 16, 'Cuisson courte. Ligne dédiée sans fruits à coque.'),
('lot-abricot', 'compote-abricot', 'DU-ABR-261205', '2026-12-05', '2027-06-05', 'ddm', 12, 12, 'Compote peu sucrée, bocal verre.'),
('lot-poire', 'poires-sirop', 'DU-POI-261206', '2026-12-06', '2027-06-06', 'ddm', 10, 10, 'Sirop léger. Calage verre obligatoire.'),
('lot-figue', 'confiture-figue-noix', 'DU-FIG-261203', '2026-12-03', '2027-09-03', 'ddm', 8, 8, 'Noix ajoutées en fin de cuisson, ligne fruits à coque.'),
('lot-tisane', 'tisane-sauge', 'DU-TIS-261128', '2026-11-28', '2028-11-28', 'ddm', 20, 20, 'Séchage à l''ombre, sachet sec.'),
('lot-thym', 'thym-jardin', 'DU-THY-261120', '2026-11-20', '2028-11-20', 'ddm', 18, 18, 'Brins effeuillés.'),
('lot-sables', 'sables-confiture', 'DU-SAB-261211', '2026-12-11', '2027-03-11', 'ddm', 14, 14, 'Atelier partagé. Pas de noix dans la recette, traces possibles.'),
('lot-rochers', 'rochers-coco', 'DU-ROC-261209', '2026-12-09', '2027-03-09', 'ddm', 12, 12, 'Ligne coco, sans fruits à coque. Blanc d''œuf cuit à cœur.'),
('lot-cookies', 'cookies-beurre', 'DU-COO-261211', '2026-12-11', '2027-03-11', 'ddm', 15, 15, 'Même atelier que les sablés.'),
('lot-cornes', 'cornes-noix', 'DU-NOI-261118', '2026-11-18', '2027-02-18', 'ddm', 18, 0, 'Fournée épuisée. La recette reste lançable si les cerneaux suffisent.'),
('lot-gnoix', 'granola-noix', 'DU-GNX-261207', '2026-12-07', '2027-04-07', 'ddm', 11, 11, 'Ligne fruits à coque. Coco déclarée en plus.'),
('lot-gcacao', 'granola-cacao', 'DU-GCA-261208', '2026-12-08', '2027-04-08', 'ddm', 9, 9, 'Ligne dédiée sans fruits à coque. Nettoyage consigné avant cuisson.'),
('lot-calcium', 'biscuits-calcium', 'DU-CAL-261210', '2026-12-10', '2027-03-10', 'ddm', 20, 20, 'Miel pesé à 4 g et coquilles à 8 g par sachet.'),
('lot-boeuf', 'biscuits-boeuf', 'DU-BOE-261214', '2026-12-14', '2026-12-28', 'dlc', 12, 8, 'DLC courte. Colis isotherme, à part de l''épicerie.'),
('lot-agneau', 'agneau-vide', 'DU-AGN-261215', '2026-12-15', '2026-12-26', 'dlc', 8, 6, 'Sous vide, transport au frais quand même.')
on conflict (id) do nothing;
