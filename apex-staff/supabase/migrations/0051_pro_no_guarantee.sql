-- The Pro plan no longer carries a lead guarantee or a minimum term. Adds a new version of its contract
-- (the old versions stay, so contracts already made keep their wording) and updates the plan's terms.
-- Before this: guarantee_leads 30, guarantee_days 60, min_term_months 2, contract version 5.
do $$
declare b text; v int; pairs text[][]; i int;
begin
  select body, version into b, v from public.contract_templates where tier = 'pro' order by version desc limit 1;
  pairs := array[
    [E'- The lead guarantee in section 4\n', ''],
    [' Paused days still count towards your minimum term.', ''],
    ['7.1 After any minimum term, either side may end', '7.1 Either side may end'],
    ['9.1 Apart from the guarantee in section 4, we do not promise', '9.1 We do not promise']
  ];
  for i in 1..array_length(pairs, 1) loop
    if position(pairs[i][1] in b) = 0 then raise exception 'pro contract wording has changed: %', pairs[i][1]; end if;
    b := replace(b, pairs[i][1], pairs[i][2]);
  end loop;
  if b !~ E'4\\. GUARANTEE\n.*\n5\\. EXCLUSIVE AREA' then raise exception 'pro contract section 4 has changed'; end if;
  b := regexp_replace(b, E'4\\. GUARANTEE\n.*\n5\\. EXCLUSIVE AREA',
    E'4. NO GUARANTEE\nThe Apex Pro plan does not include a lead guarantee. We will always work to get you as many good enquiries as your ad spend allows.\n\n5. EXCLUSIVE AREA');
  insert into public.contract_templates (tier, version, body) values ('pro', v + 1, b);
  update public.offer_tiers set guarantee_leads = null, guarantee_days = null, min_term_months = 0, updated_at = now() where key = 'pro';
end $$;
