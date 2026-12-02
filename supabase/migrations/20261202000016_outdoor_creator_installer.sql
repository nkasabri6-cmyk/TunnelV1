-- Addendum 3: TUNNEL Outdoor (billboard owners) and content creators are business types of their own;
-- signage/outdoor companies need an installer role for field crews. Additive only.
alter type public.business_type add value if not exists 'outdoor_media';
alter type public.business_type add value if not exists 'content_creator';

insert into public.role_templates(key, name_he, name_ar, name_en, permissions, sort) values
  ('installer', 'מתקין', 'فنّي تركيب', 'Installer', '{orders.view,projects.view}', 11)
on conflict (key) do nothing;
