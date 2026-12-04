-- M37: a business may pick its store's typeface from the self-hosted store-design set (public/fonts/<slug>/).
-- TUNNEL's own interface always stays in the brand fonts.
alter table public.vendor_pages add column if not exists font text
  check (font is null or font in ('heebo', 'assistant', 'alef', 'varela-round', 'secular-one', 'suez-one', 'frank-ruhl-libre', 'david-libre', 'amatic-sc', 'cairo', 'tajawal', 'noto-kufi-arabic', 'noto-naskh-arabic', 'inter', 'noto-sans', 'playfair-display'));
