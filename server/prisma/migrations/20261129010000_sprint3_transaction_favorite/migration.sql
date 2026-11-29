-- F-16 favourites (docs/sprints/sprint-3/F-16-favorites.md, decision D-15). Additive: existing rows stay NULL (not a favourite).
ALTER TABLE "Transaction" ADD COLUMN "favoritedAt" TIMESTAMP(3);

CREATE INDEX "Transaction_ownerUserId_favoritedAt_idx" ON "Transaction"("ownerUserId", "favoritedAt");
