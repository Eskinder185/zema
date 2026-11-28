#!/bin/sh
# Runs once when the production Postgres volume is created. The application role must be NOSUPERUSER NOBYPASSRLS
# (row-level security depends on it). ZEMA_DB_PASSWORD comes from .env.production.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<SQL
CREATE ROLE zema_app LOGIN PASSWORD '${ZEMA_DB_PASSWORD}' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
CREATE DATABASE zema OWNER zema_app ENCODING 'UTF8';
\connect zema
ALTER SCHEMA public OWNER TO zema_app;
SQL
