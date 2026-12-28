export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      activity_events: {
        Row: {
          actor_id: string | null
          created_at: string
          detail: string
          id: string
          title: string
          type: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          detail: string
          id?: string
          title: string
          type: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          detail?: string
          id?: string
          title?: string
          type?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          description: string
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          description: string
          key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          description?: string
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          after_state: Json | null
          at: string
          before_state: Json | null
          entity_id: string | null
          entity_ref: string | null
          entity_type: string
          id: number
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          after_state?: Json | null
          at?: string
          before_state?: Json | null
          entity_id?: string | null
          entity_ref?: string | null
          entity_type: string
          id?: never
          reason?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          after_state?: Json | null
          at?: string
          before_state?: Json | null
          entity_id?: string | null
          entity_ref?: string | null
          entity_type?: string
          id?: never
          reason?: string | null
        }
        Relationships: []
      }
      clients: {
        Row: {
          created_at: string
          created_by: string | null
          display_name: string
          external_ref: string
          id: string
          kyc_decided_at: string | null
          kyc_decided_by: string | null
          kyc_document_ref: string | null
          kyc_document_type: string | null
          kyc_note: string | null
          kyc_status: string
          kyc_submitted_at: string | null
          kyc_submitted_by: string | null
          location: string
          national_id: string | null
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          display_name: string
          external_ref: string
          id?: string
          kyc_decided_at?: string | null
          kyc_decided_by?: string | null
          kyc_document_ref?: string | null
          kyc_document_type?: string | null
          kyc_note?: string | null
          kyc_status?: string
          kyc_submitted_at?: string | null
          kyc_submitted_by?: string | null
          location: string
          national_id?: string | null
          phone?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          display_name?: string
          external_ref?: string
          id?: string
          kyc_decided_at?: string | null
          kyc_decided_by?: string | null
          kyc_document_ref?: string | null
          kyc_document_type?: string | null
          kyc_note?: string | null
          kyc_status?: string
          kyc_submitted_at?: string | null
          kyc_submitted_by?: string | null
          location?: string
          national_id?: string | null
          phone?: string | null
        }
        Relationships: []
      }
      collection_allocations: {
        Row: {
          collection_id: string
          id: number
          installment_id: string
          interest: number
          penalty: number
          principal: number
        }
        ComputedFields: never
        Insert: {
          collection_id: string
          id?: never
          installment_id: string
          interest?: number
          penalty?: number
          principal?: number
        }
        Update: {
          collection_id?: string
          id?: never
          installment_id?: string
          interest?: number
          penalty?: number
          principal?: number
        }
        Relationships: [
          {
            foreignKeyName: "collection_allocations_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_allocations_installment_id_fkey"
            columns: ["installment_id"]
            isOneToOne: false
            referencedRelation: "installments_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_allocations_installment_id_fkey"
            columns: ["installment_id"]
            isOneToOne: false
            referencedRelation: "loan_installments"
            referencedColumns: ["id"]
          },
        ]
      }
      collections: {
        Row: {
          amount: number
          id: string
          idempotency_key: string
          interest_amount: number
          loan_id: string
          method: Database["public"]["Enums"]["collection_method"]
          note: string | null
          overpayment_amount: number
          penalty_amount: number
          principal_amount: number
          reconciliation_id: string | null
          recorded_at: string
          recorded_by: string | null
          ref: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          id?: string
          idempotency_key: string
          interest_amount?: number
          loan_id: string
          method: Database["public"]["Enums"]["collection_method"]
          note?: string | null
          overpayment_amount?: number
          penalty_amount?: number
          principal_amount?: number
          reconciliation_id?: string | null
          recorded_at?: string
          recorded_by?: string | null
          ref?: string
          status?: string
        }
        Update: {
          amount?: number
          id?: string
          idempotency_key?: string
          interest_amount?: number
          loan_id?: string
          method?: Database["public"]["Enums"]["collection_method"]
          note?: string | null
          overpayment_amount?: number
          penalty_amount?: number
          principal_amount?: number
          reconciliation_id?: string | null
          recorded_at?: string
          recorded_by?: string | null
          ref?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "collections_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collections_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collections_reconciliation_id_fkey"
            columns: ["reconciliation_id"]
            isOneToOne: false
            referencedRelation: "reconciliations"
            referencedColumns: ["id"]
          },
        ]
      }
      ledger_accounts: {
        Row: {
          code: string
          kind: string
          name: string
        }
        ComputedFields: never
        Insert: {
          code: string
          kind: string
          name: string
        }
        Update: {
          code?: string
          kind?: string
          name?: string
        }
        Relationships: []
      }
      ledger_entries: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          kind: string
          loan_id: string | null
          memo: string
          ref: string
          reverses_entry_id: string | null
          source_id: string | null
          source_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          loan_id?: string | null
          memo: string
          ref?: string
          reverses_entry_id?: string | null
          source_id?: string | null
          source_type: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          loan_id?: string | null
          memo?: string
          ref?: string
          reverses_entry_id?: string | null
          source_id?: string | null
          source_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "ledger_entries_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_reverses_entry_id_fkey"
            columns: ["reverses_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_view"
            referencedColumns: ["entry_id"]
          },
          {
            foreignKeyName: "ledger_entries_reverses_entry_id_fkey"
            columns: ["reverses_entry_id"]
            isOneToOne: false
            referencedRelation: "ledger_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      ledger_lines: {
        Row: {
          account_code: string
          credit: number
          debit: number
          entry_id: string
          id: number
        }
        ComputedFields: never
        Insert: {
          account_code: string
          credit?: number
          debit?: number
          entry_id: string
          id?: never
        }
        Update: {
          account_code?: string
          credit?: number
          debit?: number
          entry_id?: string
          id?: never
        }
        Relationships: [
          {
            foreignKeyName: "ledger_lines_account_code_fkey"
            columns: ["account_code"]
            isOneToOne: false
            referencedRelation: "ledger_accounts"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "ledger_lines_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "journal_view"
            referencedColumns: ["entry_id"]
          },
          {
            foreignKeyName: "ledger_lines_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "ledger_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_applications: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          decision_reason: string | null
          id: string
          product_id: string
          ref: string
          requested_amount: number
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["application_status"]
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          id?: string
          product_id: string
          ref?: string
          requested_amount: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["application_status"]
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          id?: string
          product_id?: string
          ref?: string
          requested_amount?: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["application_status"]
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "loan_applications_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loan_applications_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "loan_products"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_installments: {
        Row: {
          due_on: string
          id: string
          interest_due: number
          interest_paid: number
          late_fee_applied: boolean
          loan_id: string
          penalty_due: number
          penalty_paid: number
          principal_due: number
          principal_paid: number
          seq: number
        }
        ComputedFields: never
        Insert: {
          due_on: string
          id?: string
          interest_due?: number
          interest_paid?: number
          late_fee_applied?: boolean
          loan_id: string
          penalty_due?: number
          penalty_paid?: number
          principal_due: number
          principal_paid?: number
          seq: number
        }
        Update: {
          due_on?: string
          id?: string
          interest_due?: number
          interest_paid?: number
          late_fee_applied?: boolean
          loan_id?: string
          penalty_due?: number
          penalty_paid?: number
          principal_due?: number
          principal_paid?: number
          seq?: number
        }
        Relationships: [
          {
            foreignKeyName: "loan_installments_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loan_installments_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans_view"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_products: {
        Row: {
          active: boolean
          code: string
          created_at: string
          cycle_days: number
          grace_days: number
          id: string
          installments: number
          late_fee_percent: number
          max_amount: number
          min_amount: number
          monthly_rate_percent: number
          name: string
          processing_fee_percent: number
          service_charge: number
          term_weeks: number
          terms_confirmed: boolean
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          cycle_days?: number
          grace_days?: number
          id?: string
          installments?: number
          late_fee_percent?: number
          max_amount?: number
          min_amount?: number
          monthly_rate_percent?: number
          name: string
          processing_fee_percent?: number
          service_charge?: number
          term_weeks: number
          terms_confirmed?: boolean
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          cycle_days?: number
          grace_days?: number
          id?: string
          installments?: number
          late_fee_percent?: number
          max_amount?: number
          min_amount?: number
          monthly_rate_percent?: number
          name?: string
          processing_fee_percent?: number
          service_charge?: number
          term_weeks?: number
          terms_confirmed?: boolean
        }
        Relationships: []
      }
      loan_write_offs: {
        Row: {
          created_at: string
          days_overdue: number
          id: string
          idempotency_key: string
          interest_waived: number
          loan_id: string
          penalty_waived: number
          principal_written_off: number
          reason: string
          written_off_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          days_overdue: number
          id?: string
          idempotency_key: string
          interest_waived: number
          loan_id: string
          penalty_waived: number
          principal_written_off: number
          reason: string
          written_off_by?: string | null
        }
        Update: {
          created_at?: string
          days_overdue?: number
          id?: string
          idempotency_key?: string
          interest_waived?: number
          loan_id?: string
          penalty_waived?: number
          principal_written_off?: number
          reason?: string
          written_off_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "loan_write_offs_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: true
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loan_write_offs_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: true
            referencedRelation: "loans_view"
            referencedColumns: ["id"]
          },
        ]
      }
      loans: {
        Row: {
          application_id: string | null
          approved_by: string | null
          client_id: string
          closed_at: string | null
          cycle_days: number
          disbursed_at: string
          disbursed_by: string | null
          disbursement_method:
            | Database["public"]["Enums"]["collection_method"]
            | null
          disbursement_ref: string | null
          due_date: string
          fee_amount: number
          grace_days: number
          id: string
          idempotency_key: string
          installments: number
          interest_total: number
          late_fee_percent: number
          monthly_rate_percent: number
          outstanding_interest: number
          outstanding_penalty: number
          outstanding_principal: number
          overpaid_credit: number
          principal_amount: number
          product_id: string
          ref: string
          status: Database["public"]["Enums"]["loan_status"]
          written_off_at: string | null
        }
        ComputedFields: never
        Insert: {
          application_id?: string | null
          approved_by?: string | null
          client_id: string
          closed_at?: string | null
          cycle_days?: number
          disbursed_at?: string
          disbursed_by?: string | null
          disbursement_method?:
            | Database["public"]["Enums"]["collection_method"]
            | null
          disbursement_ref?: string | null
          due_date: string
          fee_amount?: number
          grace_days?: number
          id?: string
          idempotency_key: string
          installments?: number
          interest_total?: number
          late_fee_percent?: number
          monthly_rate_percent?: number
          outstanding_interest?: number
          outstanding_penalty?: number
          outstanding_principal: number
          overpaid_credit?: number
          principal_amount: number
          product_id: string
          ref?: string
          status?: Database["public"]["Enums"]["loan_status"]
          written_off_at?: string | null
        }
        Update: {
          application_id?: string | null
          approved_by?: string | null
          client_id?: string
          closed_at?: string | null
          cycle_days?: number
          disbursed_at?: string
          disbursed_by?: string | null
          disbursement_method?:
            | Database["public"]["Enums"]["collection_method"]
            | null
          disbursement_ref?: string | null
          due_date?: string
          fee_amount?: number
          grace_days?: number
          id?: string
          idempotency_key?: string
          installments?: number
          interest_total?: number
          late_fee_percent?: number
          monthly_rate_percent?: number
          outstanding_interest?: number
          outstanding_penalty?: number
          outstanding_principal?: number
          overpaid_credit?: number
          principal_amount?: number
          product_id?: string
          ref?: string
          status?: Database["public"]["Enums"]["loan_status"]
          written_off_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "loans_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: true
            referencedRelation: "loan_applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loans_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loans_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "loan_products"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_reads: {
        Row: {
          notification_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          notification_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          notification_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_reads_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          audience: Database["public"]["Enums"]["app_role"]
          body: string
          created_at: string
          entity_id: string | null
          id: string
          link: string
          title: string
        }
        ComputedFields: never
        Insert: {
          audience: Database["public"]["Enums"]["app_role"]
          body: string
          created_at?: string
          entity_id?: string | null
          id?: string
          link?: string
          title: string
        }
        Update: {
          audience?: Database["public"]["Enums"]["app_role"]
          body?: string
          created_at?: string
          entity_id?: string | null
          id?: string
          link?: string
          title?: string
        }
        Relationships: []
      }
      payment_reversals: {
        Row: {
          collection_id: string
          created_at: string
          id: string
          idempotency_key: string
          reason: string
          reversed_by: string | null
        }
        ComputedFields: never
        Insert: {
          collection_id: string
          created_at?: string
          id?: string
          idempotency_key: string
          reason: string
          reversed_by?: string | null
        }
        Update: {
          collection_id?: string
          created_at?: string
          id?: string
          idempotency_key?: string
          reason?: string
          reversed_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_reversals_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: true
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          email: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
        }
        Relationships: []
      }
      reconciliations: {
        Row: {
          business_date: string
          counted_amount: number
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          expected_amount: number
          id: string
          idempotency_key: string
          method: Database["public"]["Enums"]["collection_method"]
          note: string | null
          payment_count: number
          ref: string
          status: string
          submitted_at: string
          submitted_by: string | null
          variance: number | null
        }
        ComputedFields: never
        Insert: {
          business_date: string
          counted_amount: number
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          expected_amount: number
          id?: string
          idempotency_key: string
          method: Database["public"]["Enums"]["collection_method"]
          note?: string | null
          payment_count: number
          ref?: string
          status: string
          submitted_at?: string
          submitted_by?: string | null
          variance?: never
        }
        Update: {
          business_date?: string
          counted_amount?: number
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          expected_amount?: number
          id?: string
          idempotency_key?: string
          method?: Database["public"]["Enums"]["collection_method"]
          note?: string | null
          payment_count?: number
          ref?: string
          status?: string
          submitted_at?: string
          submitted_by?: string | null
          variance?: never
        }
        Relationships: []
      }
      reversal_requests: {
        Row: {
          collection_id: string
          reason: string
          requested_at: string
          requested_by: string
        }
        ComputedFields: never
        Insert: {
          collection_id: string
          reason: string
          requested_at?: string
          requested_by: string
        }
        Update: {
          collection_id?: string
          reason?: string
          requested_at?: string
          requested_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "reversal_requests_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: true
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      installments_view: {
        Row: {
          amount_due: number | null
          amount_paid: number | null
          client_id: string | null
          client_name: string | null
          due_on: string | null
          id: string | null
          interest_due: number | null
          interest_paid: number | null
          loan_id: string | null
          loan_ref: string | null
          loan_status: Database["public"]["Enums"]["loan_status"] | null
          penalty_due: number | null
          penalty_paid: number | null
          principal_due: number | null
          principal_paid: number | null
          seq: number | null
          state: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "loan_installments_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loan_installments_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loans_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_view: {
        Row: {
          account_code: string | null
          account_name: string | null
          created_at: string | null
          created_by: string | null
          credit: number | null
          debit: number | null
          entry_id: string | null
          id: number | null
          kind: string | null
          loan_id: string | null
          memo: string | null
          ref: string | null
          source_id: string | null
          source_type: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "ledger_entries_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_lines_account_code_fkey"
            columns: ["account_code"]
            isOneToOne: false
            referencedRelation: "ledger_accounts"
            referencedColumns: ["code"]
          },
        ]
      }
      loans_view: {
        Row: {
          application_id: string | null
          approved_by: string | null
          client_id: string | null
          client_name: string | null
          client_ref: string | null
          closed_at: string | null
          cycle_days: number | null
          days_overdue: number | null
          disbursed_at: string | null
          disbursed_by: string | null
          disbursement_method:
            | Database["public"]["Enums"]["collection_method"]
            | null
          disbursement_ref: string | null
          due_date: string | null
          effective_status: string | null
          fee_amount: number | null
          grace_days: number | null
          id: string | null
          installments: number | null
          interest_total: number | null
          late_fee_percent: number | null
          monthly_rate_percent: number | null
          next_due_amount: number | null
          next_due_on: string | null
          oldest_overdue_on: string | null
          outstanding_interest: number | null
          outstanding_penalty: number | null
          outstanding_principal: number | null
          overpaid_credit: number | null
          principal_amount: number | null
          product_id: string | null
          product_name: string | null
          ref: string | null
          status: Database["public"]["Enums"]["loan_status"] | null
          total_outstanding: number | null
          written_off_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "loans_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: true
            referencedRelation: "loan_applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loans_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loans_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "loan_products"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      allocation_example: {
        Args: {
          _amount: number
          _installments?: number
          _interest?: number
          _order: Json
          _penalty?: number
          _principal?: number
          _scope: string
        }
        Returns: Json
      }
      apply_component: {
        Args: { _avail: number; _col: string; _comp: string; _inst: string }
        Returns: number
      }
      apply_late_fees: { Args: Record<PropertyKey, never>; Returns: number }
      cash_account: {
        Args: { _m: Database["public"]["Enums"]["collection_method"] }
        Returns: string
      }
      confirm_product: {
        Args: { _confirmed: boolean; _id: string }
        Returns: undefined
      }
      create_application: {
        Args: { _amount: number; _client: string; _product: string }
        Returns: string
      }
      create_client: {
        Args: { _location: string; _name: string; _ref: string }
        Returns: string
      }
      decide_kyc: {
        Args: { _approve: boolean; _client: string; _note?: string }
        Returns: string
      }
      decide_reconciliation: {
        Args: { _approve: boolean; _id: string; _note?: string }
        Returns: string
      }
      disburse_loan: {
        Args: {
          _application: string
          _idempotency_key: string
          _method: Database["public"]["Enums"]["collection_method"]
          _reference: string
        }
        Returns: string
      }
      finance_check: { Args: Record<PropertyKey, never>; Returns: Json }
      fmt_ugx: { Args: { _n: number }; Returns: string }
      grant_staff: { Args: { _user: string }; Returns: undefined }
      has_any_role: {
        Args: { _roles: Database["public"]["Enums"]["app_role"][] }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      kampala_today: { Args: Record<PropertyKey, never>; Returns: string }
      loan_statement: { Args: { _loan: string }; Returns: Json }
      log_activity: {
        Args: { _detail: string; _title: string; _type: string }
        Returns: undefined
      }
      mark_notifications_read: { Args: { _ids?: string[] }; Returns: number }
      notify: {
        Args: {
          _audience: Database["public"]["Enums"]["app_role"]
          _body: string
          _entity: string
          _link: string
          _title: string
        }
        Returns: undefined
      }
      par_trend: {
        Args: { _points?: number; _step_days?: number }
        Returns: Json
      }
      portfolio_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      post_entry: {
        Args: {
          _kind: string
          _lines: Json
          _loan: string
          _memo: string
          _reverses?: string
          _source_id: string
          _source_type: string
        }
        Returns: string
      }
      record_payment: {
        Args: {
          _amount: number
          _idempotency_key: string
          _loan: string
          _method: Database["public"]["Enums"]["collection_method"]
          _note?: string
        }
        Returns: Json
      }
      register_client: {
        Args: {
          _location: string
          _name: string
          _national_id?: string
          _phone?: string
          _ref: string
        }
        Returns: string
      }
      require_role: {
        Args: { _roles: Database["public"]["Enums"]["app_role"][] }
        Returns: undefined
      }
      reverse_payment: {
        Args: { _collection: string; _idempotency_key: string; _reason: string }
        Returns: Json
      }
      save_product: {
        Args: {
          _active: boolean
          _code: string
          _cycle_days: number
          _grace_days: number
          _id: string
          _installments: number
          _late_fee: number
          _max_amount: number
          _min_amount: number
          _monthly_rate: number
          _name: string
          _processing_fee: number
        }
        Returns: string
      }
      save_setting: { Args: { _key: string; _value: Json }; Returns: undefined }
      set_staff_roles: {
        Args: {
          _roles: Database["public"]["Enums"]["app_role"][]
          _user: string
        }
        Returns: undefined
      }
      setting: { Args: { _key: string }; Returns: Json }
      setting_bool: { Args: { _key: string }; Returns: boolean }
      staff_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          display_name: string
          id: string
          roles: string[]
        }[]
      }
      staff_scorecard: { Args: Record<PropertyKey, never>; Returns: Json }
      submit_kyc: {
        Args: { _client: string; _document_ref: string; _document_type: string }
        Returns: string
      }
      submit_reconciliation: {
        Args: {
          _counted: number
          _date: string
          _idempotency_key: string
          _method: Database["public"]["Enums"]["collection_method"]
          _note: string
        }
        Returns: string
      }
      transition_application: {
        Args: {
          _expected: Database["public"]["Enums"]["application_status"]
          _id: string
          _reason?: string
          _to: Database["public"]["Enums"]["application_status"]
        }
        Returns: Database["public"]["Enums"]["application_status"]
      }
      write_audit: {
        Args: {
          _action: string
          _after: Json
          _before: Json
          _eid: string
          _eref: string
          _etype: string
          _reason: string
        }
        Returns: undefined
      }
      write_off_loan: {
        Args: { _idempotency_key: string; _loan: string; _reason: string }
        Returns: string
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "staff"
        | "manager"
        | "officer"
        | "collector"
        | "accountant"
      application_status:
        | "draft"
        | "submitted"
        | "under_review"
        | "approved"
        | "declined"
        | "disbursed"
      collection_method: "cash" | "mobile_money"
      loan_status: "active" | "overdue" | "completed" | "written_off"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "admin",
        "staff",
        "manager",
        "officer",
        "collector",
        "accountant",
      ],
      application_status: [
        "draft",
        "submitted",
        "under_review",
        "approved",
        "declined",
        "disbursed",
      ],
      collection_method: ["cash", "mobile_money"],
      loan_status: ["active", "overdue", "completed", "written_off"],
    },
  },
} as const
