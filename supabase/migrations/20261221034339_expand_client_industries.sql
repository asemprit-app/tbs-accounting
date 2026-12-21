-- Extend the existing classification check without rewriting any client or report rows.
alter table public.clients
  drop constraint clients_industry_check,
  add constraint clients_industry_check check (industry in ('general', 'services', 'retail', 'restaurant', 'bakery', 'bookstore_cafe', 'poultry_eggs', 'coworking', 'pharmacy', 'healthcare', 'primary_care', 'aesthetic_gynecology', 'veterinary', 'eldercare', 'gym', 'construction', 'hospitality', 'solar', 'customs_logistics', 'lottery_retail', 'insurance', 'hvac', 'commercial_leasing', 'nonprofit', 'septic_services', 'entertainment_events', 'auto_repair', 'wellness_aesthetics', 'financial_consulting', 'pharma_validation'));
