-- One cook's account, for development databases: what `loadAccount`
-- (account.ts) puts back, one line of JSON for each table, in the order it
-- needs. `cocochef.account` names the cook. mise-tasks/backup.sh runs this on
-- each backup it restores.
--
-- Nothing of anyone else's may come along, so only the tables here are copied,
-- and a row that points at another cook's recipe or photo is left out or loses
-- the pointer. So is anything that lets its holder in: sessions, passwords, tokens and
-- links to what is shared.
with me as (
	select current_setting('cocochef.account') as id
),
wanted as (
	select recipe_id as id from shelf_recipes, me where user_id = me.id
	union select recipe_id from cook_plans, me where user_id = me.id
	union select recipe_id from cooking_progress, me where user_id = me.id
	union select recipe_id from cooked_meals, me where user_id = me.id
	union select recipe_id from recipe_shares, me where user_id = me.id
	union select forked_from_id from recipes, me where user_id = me.id
	union select recipe_id from grocery_items, me where user_id = me.id
	union select r.recipe_id from grocery_item_recipes r
		join grocery_items g on g.id = r.item_id, me where g.user_id = me.id
),
kept as (
	select r.* from recipes r, me
	where r.user_id = me.id
		or (r.user_id is null and r.id in (select id from wanted))
),
copied (position, name, item) as (
	select 1, 'user', to_jsonb(t) || jsonb_build_object('image',
		case when t.image ~ '^https?://' or starts_with(t.image, 'avatars/' || me.id || '-')
			then t.image end)
	from "user" t, me where t.id = me.id
	union all
	select 2, 'account', to_jsonb(t)
		|| '{"password": null, "access_token": null, "refresh_token": null, "id_token": null}'
	from account t, me where t.user_id = me.id
	union all
	select 3, 'recipes', to_jsonb(t) || jsonb_build_object(
		'image_url',
		case when t.image_url ~ '^https?://' or starts_with(t.image_url, 'recipes/' || me.id || '-')
			then t.image_url end,
		'forked_from_id',
		case when t.forked_from_id in (select id from kept) then t.forked_from_id end)
	from kept t, me
	union all
	select 4, 'recipe_ingredients', to_jsonb(t) from recipe_ingredients t
	where t.recipe_id in (select id from kept)
	union all
	select 5, 'recipe_steps', to_jsonb(t) from recipe_steps t
	where t.recipe_id in (select id from kept)
	union all
	select 6, 'recipe_pages', to_jsonb(t) from recipe_pages t
	where t.recipe_id in (select id from kept)
	union all
	select 7, 'recipe_rating_counts', to_jsonb(t) from recipe_rating_counts t
	where t.recipe_id in (select id from kept)
	union all
	select 8, 'meal_tags', to_jsonb(t) from meal_tags t
	where t.key in (select source_url from kept union select 'recipe:' || id from kept)
	union all
	select 9, 'shelf_recipes', to_jsonb(t) from shelf_recipes t, me
	where t.user_id = me.id and t.recipe_id in (select id from kept)
	union all
	select 10, 'pantry_items', to_jsonb(t) from pantry_items t, me
	where t.user_id = me.id
	union all
	select 11, 'grocery_items', to_jsonb(t)
		|| case when t.recipe_id in (select id from kept) then '{}'
			else '{"recipe_id": null, "recipe_title": null}'::jsonb end
		|| case when t.stocked_id in (select id from pantry_items where user_id = me.id) then '{}'
			else '{"stocked_id": null}'::jsonb end
	from grocery_items t, me where t.user_id = me.id
	union all
	select 12, 'grocery_item_recipes', to_jsonb(t) from grocery_item_recipes t
		join grocery_items g on g.id = t.item_id, me
	where g.user_id = me.id and t.recipe_id in (select id from kept)
	union all
	select 13, 'cook_plans', to_jsonb(t) from cook_plans t, me
	where t.user_id = me.id and t.recipe_id in (select id from kept)
	union all
	select 14, 'cooking_progress', to_jsonb(t) from cooking_progress t, me
	where t.user_id = me.id and t.recipe_id in (select id from kept)
	union all
	select 15, 'cooked_meals', to_jsonb(t) from cooked_meals t, me
	where t.user_id = me.id and t.recipe_id in (select id from kept)
	union all
	select 16, 'sharing_profiles', to_jsonb(t) from sharing_profiles t, me
	where t.user_id = me.id
	union all
	select 17, 'recipe_shares', to_jsonb(t)
		|| jsonb_build_object('token', gen_random_uuid())
	from recipe_shares t, me
	where t.user_id = me.id and t.recipe_id in (select id from kept)
)
select jsonb_build_object('table', name, 'rows', jsonb_agg(item)) as line
from copied group by position, name order by position
