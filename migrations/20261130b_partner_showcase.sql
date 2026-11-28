-- Vitrine membres des partenaires (page « Nos partenaires » réservée aux
-- membres connectés) : mise à la une, rang, adresse publique de la fiche,
-- accroche et photo de couverture. Le statut « published » du lieu reste la
-- seule condition d'affichage. Additive et idempotente.
ALTER TABLE partners
  ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS featured_rank SMALLINT,
  ADD COLUMN IF NOT EXISTS public_slug TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_partners_public_slug_unique
  ON partners (public_slug) WHERE public_slug IS NOT NULL;

ALTER TABLE partner_venues
  ADD COLUMN IF NOT EXISTS headline TEXT,
  ADD COLUMN IF NOT EXISTS cover_photo_url TEXT;
