-- The beta site's login to production's database: it reads and writes rows, but
-- can't create, change or drop a table. Run it as the login that runs the
-- migrations, which owns the tables, so that tables added later are open to it
-- too. Running it again sets a new password.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v password=… -f scripts/beta-login.sql
\set QUIET on
begin;

select 'create role beta_app'
where not exists (select from pg_roles where rolname = 'beta_app') \gexec

alter role beta_app login nosuperuser nocreatedb nocreaterole noreplication
	nobypassrls password :'password';

grant usage on schema public to beta_app;
grant select, insert, update, delete on all tables in schema public to beta_app;
grant usage, select on all sequences in schema public to beta_app;

alter default privileges in schema public
	grant select, insert, update, delete on tables to beta_app;
alter default privileges in schema public
	grant usage, select on sequences to beta_app;

commit;
