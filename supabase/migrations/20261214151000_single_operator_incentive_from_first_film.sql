-- Single-operator incentive starts with the first film.
update public.company_settings
set incentive_single_threshold = 0,
    incentive_single_rate = coalesce(incentive_single_rate, 10),
    incentive_team_threshold = coalesce(incentive_team_threshold, 60),
    incentive_team_rate = coalesce(incentive_team_rate, 7)
where incentive_single_threshold is distinct from 0;
