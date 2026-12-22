-- =====================================================================
-- Correção: a chave secreta (papel service_role), usada pelo servidor na
-- gestão de usuários, também precisa de acesso às tabelas.
-- Rode no SQL Editor. Pode ser executado mais de uma vez.
-- =====================================================================
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
