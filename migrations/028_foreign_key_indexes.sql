BEGIN;

-- Supporting indexes for the existing foreign keys reported by Supabase's
-- database advisor. These use the referenced key as the leading column.
CREATE INDEX IF NOT EXISTS allocation_policies_approved_by_idx ON allocation_policies (approved_by);
CREATE INDEX IF NOT EXISTS application_transition_history_actor_idx ON application_transition_history (actor_user_id);
CREATE INDEX IF NOT EXISTS audit_events_actor_user_id_idx ON audit_events (actor_user_id);
CREATE INDEX IF NOT EXISTS collector_assignments_branch_id_idx ON collector_assignments (branch_id);
CREATE INDEX IF NOT EXISTS field_collection_records_client_idx ON field_collection_records (client_id);
CREATE INDEX IF NOT EXISTS field_collection_records_collector_idx ON field_collection_records (collector_id);
CREATE INDEX IF NOT EXISTS field_collection_records_loan_idx ON field_collection_records (loan_id);
CREATE INDEX IF NOT EXISTS kyc_records_reviewed_by_idx ON kyc_records (reviewed_by);
CREATE INDEX IF NOT EXISTS ledger_transactions_posted_by_idx ON ledger_transactions (posted_by);
CREATE INDEX IF NOT EXISTS loan_applications_approved_by_idx ON loan_applications (approved_by);
CREATE INDEX IF NOT EXISTS loan_applications_branch_id_idx ON loan_applications (branch_id);
CREATE INDEX IF NOT EXISTS loan_applications_client_id_idx ON loan_applications (client_id);
CREATE INDEX IF NOT EXISTS loan_applications_created_by_idx ON loan_applications (created_by);
CREATE INDEX IF NOT EXISTS loan_applications_product_id_idx ON loan_applications (product_id);
CREATE INDEX IF NOT EXISTS loan_applications_risk_assessment_id_idx ON loan_applications (risk_assessment_id);
CREATE INDEX IF NOT EXISTS loan_disbursements_posted_by_idx ON loan_disbursements (posted_by);
CREATE INDEX IF NOT EXISTS loans_client_id_idx ON loans (client_id);
CREATE INDEX IF NOT EXISTS overpayment_holdings_loan_id_idx ON overpayment_holdings (loan_id);
CREATE INDEX IF NOT EXISTS par_threshold_config_updated_by_idx ON par_threshold_config (updated_by);
CREATE INDEX IF NOT EXISTS payments_recorded_by_idx ON payments (recorded_by);
CREATE INDEX IF NOT EXISTS pool_allocations_capital_pool_id_idx ON pool_allocations (capital_pool_id);
CREATE INDEX IF NOT EXISTS pool_allocations_policy_version_idx ON pool_allocations (policy_version);
CREATE INDEX IF NOT EXISTS reconciliations_reviewed_by_idx ON reconciliations (reviewed_by);
CREATE INDEX IF NOT EXISTS reconciliations_submitted_by_idx ON reconciliations (submitted_by);
CREATE INDEX IF NOT EXISTS risk_assessments_assessed_by_idx ON risk_assessments (assessed_by);
CREATE INDEX IF NOT EXISTS role_permissions_permission_id_idx ON role_permissions (permission_id);
CREATE INDEX IF NOT EXISTS users_branch_id_idx ON users (branch_id);
CREATE INDEX IF NOT EXISTS users_role_id_idx ON users (role_id);

-- New feature tables also index their foreign keys so advisor results remain
-- clean after migrations 023 through 026 are installed.
CREATE INDEX IF NOT EXISTS application_guarantors_recorded_by_idx ON application_guarantors (recorded_by);
CREATE INDEX IF NOT EXISTS application_collateral_reviewed_by_idx ON application_collateral_assets (reviewed_by);
CREATE INDEX IF NOT EXISTS application_collateral_recorded_by_idx ON application_collateral_assets (recorded_by);
CREATE INDEX IF NOT EXISTS loan_restructure_loan_id_idx ON loan_restructure_requests (loan_id);
CREATE INDEX IF NOT EXISTS loan_restructure_submitted_by_idx ON loan_restructure_requests (submitted_by);
CREATE INDEX IF NOT EXISTS loan_restructure_reviewed_by_idx ON loan_restructure_requests (reviewed_by);
CREATE INDEX IF NOT EXISTS client_import_batches_created_by_idx ON client_import_batches (created_by);
CREATE INDEX IF NOT EXISTS chart_of_accounts_updated_by_idx ON chart_of_accounts (updated_by);
CREATE INDEX IF NOT EXISTS accounting_periods_created_by_idx ON accounting_periods (created_by);
CREATE INDEX IF NOT EXISTS accounting_periods_closed_by_idx ON accounting_periods (closed_by);
CREATE INDEX IF NOT EXISTS ledger_entries_account_code_idx ON ledger_entries (account_code);

COMMIT;
