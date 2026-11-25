-- Runs once when the Docker Postgres volume is created (as the bootstrap superuser).
-- The application role must NOT be a superuser or have BYPASSRLS, otherwise
-- row-level security is silently skipped. Development credentials only.
CREATE ROLE zema_app LOGIN PASSWORD 'zema' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
CREATE DATABASE zema OWNER zema_app ENCODING 'UTF8';
CREATE DATABASE zema_test OWNER zema_app ENCODING 'UTF8';
\connect zema
ALTER SCHEMA public OWNER TO zema_app;
\connect zema_test
ALTER SCHEMA public OWNER TO zema_app;
