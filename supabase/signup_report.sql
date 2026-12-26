-- Read-only. Supabase → SQL Editor: newsletter signups by form, traffic source and page.
select split_part(source, ' | ', 1) as form,
       coalesce(nullif(split_part(source, ' | ', 2), ''), 'not recorded') as came_from,
       page, count(*) as signups, max(created_at) as latest
from public.newsletter_subscribers
where email <> 'weq-signup-test@example.com'
group by 1, 2, 3 order by signups desc, latest desc;
