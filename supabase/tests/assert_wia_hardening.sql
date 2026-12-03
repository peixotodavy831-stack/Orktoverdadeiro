-- Local PostgreSQL 17 only. All fixtures are rolled back by the included contracts.
\ir assert_wia_request_provenance.sql
begin;
\ir assert_security_contract.sql
rollback;
\ir assert_proposal_recovery.sql
\ir assert_whatsapp_reply_approval.sql
\ir assert_wia_chat_privacy.sql
