-- Leaves one cook's data and the recipes everyone can search, in a throwaway
-- copy of a backup that mise-tasks/beta-refresh.sh sends to beta.
-- `cocochef.account` names the cook. Never run it on a site's own database.
--
-- Everything a cook has hangs off their account and goes with it, which leaves
-- what this one's rows say about the others.
do $$
begin
	if not exists (
		select from "user" where id = current_setting('cocochef.account')
	) then
		raise exception 'This copy has no such cook.';
	end if;
end
$$;

delete from "user" where id <> current_setting('cocochef.account');

update recipes set image_url = null
where image_url !~ '^https?://'
	and not starts_with(image_url, 'recipes/' || current_setting('cocochef.account') || '-');

update grocery_items set recipe_title = null where recipe_id is null;

-- Each is filed under its recipe's link, which can be one only its cook had.
delete from meal_tags where key not in (
	select source_url from recipes where source_url is not null
	union all select 'recipe:' || id from recipes
);

-- Nor anything that lets its holder in, or that beta couldn't use: its keys and
-- its /mcp are its own. A list shared there may have been stopped since.
truncate session, verification, device_code, jwks, oauth_client, oauth_resource,
	grocery_shares cascade;

update account set password = null, access_token = null, refresh_token = null,
	id_token = null;

update recipe_shares set token = gen_random_uuid();
