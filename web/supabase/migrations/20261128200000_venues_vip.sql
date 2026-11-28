-- Second venue (Harbour Park football stadium) brings VIP skybox seats.
-- Pricing already reads ev.prices->>category, so allowing the category is enough.
alter table public.venue_sections drop constraint if exists venue_sections_category_check;
alter table public.venue_sections
  add constraint venue_sections_category_check
  check (category in ('VIP', 'Premium', 'Gold', 'Silver', 'Bronze'));
