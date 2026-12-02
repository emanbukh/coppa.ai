
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "academic_rulesets": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"institution_id": string | null,"key": string,"retired_at": string | null,"rules": NonNullable<Json>,"source_reference": string,"status": Database["public"]['Enums']["ruleset_status"],"verified_at": string | null,"verified_by": string | null,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"institution_id"?: string | null,"key": string,"retired_at"?: string | null,"rules": NonNullable<Json>,"source_reference": string,"status"?: Database["public"]['Enums']["ruleset_status"],"verified_at"?: string | null,"verified_by"?: string | null,"version": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"institution_id"?: string | null,"key"?: string,"retired_at"?: string | null,"rules"?: NonNullable<Json>,"source_reference"?: string,"status"?: Database["public"]['Enums']["ruleset_status"],"verified_at"?: string | null,"verified_by"?: string | null,"version"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "academic_rulesets_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"details": NonNullable<Json>,"entity_id": string | null,"entity_type": string,"id": number,"institution_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity_id"?: string | null,"entity_type": string,"id"?: never,"institution_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity_id"?: string | null,"entity_type"?: string,"id"?: never,"institution_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"clo_plo_mappings": {
                  Row: {
                    "clo_id": string,"institution_id": string,"plo_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clo_id": string,"institution_id": string,"plo_id": string
                  }
                  Update: {
                    "clo_id"?: string,"institution_id"?: string,"plo_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clo_plo_mappings_clo_same_tenant"
      columns: ["clo_id","institution_id"]
isOneToOne: false
      referencedRelation: "course_outcomes"
      referencedColumns: ["id","institution_id"]
    },{
      foreignKeyName: "clo_plo_mappings_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clo_plo_mappings_plo_same_tenant"
      columns: ["plo_id","institution_id"]
isOneToOne: false
      referencedRelation: "programme_outcomes"
      referencedColumns: ["id","institution_id"]
    }
                  ]
                },"clo_results": {
                  Row: {
                    "assessed": number,"clo_id": string,"histogram": (number)[],"institution_id": string,"offering_id": string,"score_sum": number
                  }
                  ComputedFields: never
                  Insert: {
                    "assessed": number,"clo_id": string,"histogram": (number)[],"institution_id": string,"offering_id": string,"score_sum": number
                  }
                  Update: {
                    "assessed"?: number,"clo_id"?: string,"histogram"?: (number)[],"institution_id"?: string,"offering_id"?: string,"score_sum"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "clo_results_clo_id_institution_id_fkey"
      columns: ["clo_id","institution_id"]
isOneToOne: false
      referencedRelation: "course_outcomes"
      referencedColumns: ["id","institution_id"]
    },{
      foreignKeyName: "clo_results_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clo_results_offering_id_institution_id_fkey"
      columns: ["offering_id","institution_id"]
isOneToOne: false
      referencedRelation: "course_offerings"
      referencedColumns: ["id","institution_id"]
    }
                  ]
                },"conversations": {
                  Row: {
                    "agent_id": string,"course_id": string | null,"created_at": string,"id": string,"institution_id": string,"title": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent_id": string,"course_id"?: string | null,"created_at"?: string,"id"?: string,"institution_id": string,"title"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "agent_id"?: string,"course_id"?: string | null,"created_at"?: string,"id"?: string,"institution_id"?: string,"title"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_course_same_tenant"
      columns: ["course_id","institution_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id","institution_id"]
    },{
      foreignKeyName: "conversations_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"course_offerings": {
                  Row: {
                    "course_id": string,"id": string,"imported_at": string,"imported_by": string | null,"institution_id": string,"session_label": string,"source_file": string | null,"students": number
                  }
                  ComputedFields: never
                  Insert: {
                    "course_id": string,"id"?: string,"imported_at"?: string,"imported_by"?: string | null,"institution_id": string,"session_label": string,"source_file"?: string | null,"students"?: number
                  }
                  Update: {
                    "course_id"?: string,"id"?: string,"imported_at"?: string,"imported_by"?: string | null,"institution_id"?: string,"session_label"?: string,"source_file"?: string | null,"students"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "course_offerings_course_id_institution_id_fkey"
      columns: ["course_id","institution_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id","institution_id"]
    },{
      foreignKeyName: "course_offerings_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"course_outcomes": {
                  Row: {
                    "code": string,"course_id": string,"created_at": string,"id": string,"institution_id": string,"statement": string,"taxonomy_level": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"course_id": string,"created_at"?: string,"id"?: string,"institution_id": string,"statement": string,"taxonomy_level"?: string | null
                  }
                  Update: {
                    "code"?: string,"course_id"?: string,"created_at"?: string,"id"?: string,"institution_id"?: string,"statement"?: string,"taxonomy_level"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "course_outcomes_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "course_outcomes_same_tenant"
      columns: ["course_id","institution_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id","institution_id"]
    }
                  ]
                },"courses": {
                  Row: {
                    "code": string,"created_at": string,"credits": number | null,"id": string,"institution_id": string,"name": string,"programme_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"credits"?: number | null,"id"?: string,"institution_id": string,"name": string,"programme_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"credits"?: number | null,"id"?: string,"institution_id"?: string,"name"?: string,"programme_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "courses_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "courses_programme_same_tenant"
      columns: ["programme_id","institution_id"]
isOneToOne: false
      referencedRelation: "programmes"
      referencedColumns: ["id","institution_id"]
    }
                  ]
                },"document_reviews": {
                  Row: {
                    "actor_id": string | null,"comment": string | null,"created_at": string,"decision": string,"document_id": string,"id": string,"institution_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"comment"?: string | null,"created_at"?: string,"decision": string,"document_id": string,"id"?: string,"institution_id": string,"version": number
                  }
                  Update: {
                    "actor_id"?: string | null,"comment"?: string | null,"created_at"?: string,"decision"?: string,"document_id"?: string,"id"?: string,"institution_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_reviews_document_id_institution_id_fkey"
      columns: ["document_id","institution_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","institution_id"]
    },{
      foreignKeyName: "document_reviews_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"document_versions": {
                  Row: {
                    "content": NonNullable<Json>,"created_at": string,"created_by": string,"document_id": string,"id": string,"institution_id": string,"ruleset_id": string | null,"template_id": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "content": NonNullable<Json>,"created_at"?: string,"created_by": string,"document_id": string,"id"?: string,"institution_id": string,"ruleset_id"?: string | null,"template_id"?: string | null,"version": number
                  }
                  Update: {
                    "content"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string,"document_id"?: string,"id"?: string,"institution_id"?: string,"ruleset_id"?: string | null,"template_id"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_versions_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_versions_ruleset_id_fkey"
      columns: ["ruleset_id"]
isOneToOne: false
      referencedRelation: "academic_rulesets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "document_versions_same_tenant"
      columns: ["document_id","institution_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","institution_id"]
    },{
      foreignKeyName: "document_versions_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "templates"
      referencedColumns: ["id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"approved_version": number | null,"course_id": string | null,"created_at": string,"created_by": string,"current_version": number,"doc_type": string,"id": string,"institution_id": string,"status": Database["public"]['Enums']["record_status"],"submitted_at": string | null,"submitted_by": string | null,"template_id": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"approved_version"?: number | null,"course_id"?: string | null,"created_at"?: string,"created_by": string,"current_version"?: number,"doc_type": string,"id"?: string,"institution_id": string,"status"?: Database["public"]['Enums']["record_status"],"submitted_at"?: string | null,"submitted_by"?: string | null,"template_id"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"approved_version"?: number | null,"course_id"?: string | null,"created_at"?: string,"created_by"?: string,"current_version"?: number,"doc_type"?: string,"id"?: string,"institution_id"?: string,"status"?: Database["public"]['Enums']["record_status"],"submitted_at"?: string | null,"submitted_by"?: string | null,"template_id"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_course_same_tenant"
      columns: ["course_id","institution_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id","institution_id"]
    },{
      foreignKeyName: "documents_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "templates"
      referencedColumns: ["id"]
    }
                  ]
                },"institutions": {
                  Row: {
                    "active_ruleset_id": string | null,"created_at": string,"created_by": string,"id": string,"name": string,"require_mfa_admins": boolean,"slug": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active_ruleset_id"?: string | null,"created_at"?: string,"created_by": string,"id"?: string,"name": string,"require_mfa_admins"?: boolean,"slug": string,"updated_at"?: string
                  }
                  Update: {
                    "active_ruleset_id"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"name"?: string,"require_mfa_admins"?: boolean,"slug"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "institutions_active_ruleset_id_fkey"
      columns: ["active_ruleset_id"]
isOneToOne: false
      referencedRelation: "academic_rulesets"
      referencedColumns: ["id"]
    }
                  ]
                },"invitations": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"email": string,"expires_at": string,"id": string,"institution_id": string,"invited_by": string,"role": Database["public"]['Enums']["app_role"],"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email": string,"expires_at"?: string,"id"?: string,"institution_id": string,"invited_by": string,"role"?: Database["public"]['Enums']["app_role"],"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"institution_id"?: string,"invited_by"?: string,"role"?: Database["public"]['Enums']["app_role"],"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitations_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"jobs": {
                  Row: {
                    "created_at": string,"created_by": string | null,"error": string | null,"id": string,"institution_id": string,"payload": NonNullable<Json>,"result": Json | null,"status": Database["public"]['Enums']["job_status"],"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"error"?: string | null,"id"?: string,"institution_id": string,"payload"?: NonNullable<Json>,"result"?: Json | null,"status"?: Database["public"]['Enums']["job_status"],"type": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"error"?: string | null,"id"?: string,"institution_id"?: string,"payload"?: NonNullable<Json>,"result"?: Json | null,"status"?: Database["public"]['Enums']["job_status"],"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "jobs_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"knowledge_chunks": {
                  Row: {
                    "chunk_index": number,"content": string,"created_at": string,"embedding": string | null,"id": string,"institution_id": string,"metadata": NonNullable<Json>,"source_id": string | null,"source_path": string,"tsv": unknown
                  }
                  ComputedFields: never
                  Insert: {
                    "chunk_index": number,"content": string,"created_at"?: string,"embedding"?: string | null,"id"?: string,"institution_id": string,"metadata"?: NonNullable<Json>,"source_id"?: string | null,"source_path": string,"tsv"?: never
                  }
                  Update: {
                    "chunk_index"?: number,"content"?: string,"created_at"?: string,"embedding"?: string | null,"id"?: string,"institution_id"?: string,"metadata"?: NonNullable<Json>,"source_id"?: string | null,"source_path"?: string,"tsv"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "knowledge_chunks_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "knowledge_chunks_source_same_tenant"
      columns: ["source_id","institution_id"]
isOneToOne: false
      referencedRelation: "knowledge_sources"
      referencedColumns: ["id","institution_id"]
    }
                  ]
                },"knowledge_sources": {
                  Row: {
                    "chunk_count": number,"created_at": string,"error": string | null,"file_name": string,"id": string,"institution_id": string,"mime_type": string,"size_bytes": number,"status": string,"storage_path": string,"title": string,"updated_at": string,"uploaded_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chunk_count"?: number,"created_at"?: string,"error"?: string | null,"file_name": string,"id"?: string,"institution_id": string,"mime_type": string,"size_bytes": number,"status"?: string,"storage_path": string,"title": string,"updated_at"?: string,"uploaded_by": string
                  }
                  Update: {
                    "chunk_count"?: number,"created_at"?: string,"error"?: string | null,"file_name"?: string,"id"?: string,"institution_id"?: string,"mime_type"?: string,"size_bytes"?: number,"status"?: string,"storage_path"?: string,"title"?: string,"updated_at"?: string,"uploaded_by"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "knowledge_sources_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "created_at": string,"id": string,"institution_id": string,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"institution_id": string,"role"?: Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"institution_id"?: string,"role"?: Database["public"]['Enums']["app_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "agent_id": string | null,"content": string,"conversation_id": string,"created_at": string,"id": string,"institution_id": string,"metadata": NonNullable<Json>,"role": Database["public"]['Enums']["message_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "agent_id"?: string | null,"content": string,"conversation_id": string,"created_at"?: string,"id"?: string,"institution_id": string,"metadata"?: NonNullable<Json>,"role": Database["public"]['Enums']["message_role"]
                  }
                  Update: {
                    "agent_id"?: string | null,"content"?: string,"conversation_id"?: string,"created_at"?: string,"id"?: string,"institution_id"?: string,"metadata"?: NonNullable<Json>,"role"?: Database["public"]['Enums']["message_role"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_same_tenant"
      columns: ["conversation_id","institution_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id","institution_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"email": string | null,"full_name": string | null,"id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: string | null,"full_name"?: string | null,"id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string | null,"full_name"?: string | null,"id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"programme_outcomes": {
                  Row: {
                    "code": string,"created_at": string,"domain": string | null,"id": string,"institution_id": string,"programme_id": string,"statement": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"domain"?: string | null,"id"?: string,"institution_id": string,"programme_id": string,"statement": string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"domain"?: string | null,"id"?: string,"institution_id"?: string,"programme_id"?: string,"statement"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "programme_outcomes_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "programme_outcomes_same_tenant"
      columns: ["programme_id","institution_id"]
isOneToOne: false
      referencedRelation: "programmes"
      referencedColumns: ["id","institution_id"]
    }
                  ]
                },"programmes": {
                  Row: {
                    "code": string,"created_at": string,"id": string,"institution_id": string,"level": string | null,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"id"?: string,"institution_id": string,"level"?: string | null,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"id"?: string,"institution_id"?: string,"level"?: string | null,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "programmes_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"templates": {
                  Row: {
                    "created_at": string,"created_by": string | null,"definition": NonNullable<Json>,"doc_type": string,"id": string,"institution_id": string | null,"name": string,"retired_at": string | null,"ruleset_id": string | null,"source_reference": string,"status": Database["public"]['Enums']["ruleset_status"],"verified_at": string | null,"verified_by": string | null,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"definition": NonNullable<Json>,"doc_type": string,"id"?: string,"institution_id"?: string | null,"name": string,"retired_at"?: string | null,"ruleset_id"?: string | null,"source_reference": string,"status"?: Database["public"]['Enums']["ruleset_status"],"verified_at"?: string | null,"verified_by"?: string | null,"version": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"definition"?: NonNullable<Json>,"doc_type"?: string,"id"?: string,"institution_id"?: string | null,"name"?: string,"retired_at"?: string | null,"ruleset_id"?: string | null,"source_reference"?: string,"status"?: Database["public"]['Enums']["ruleset_status"],"verified_at"?: string | null,"verified_by"?: string | null,"version"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "templates_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "templates_ruleset_id_fkey"
      columns: ["ruleset_id"]
isOneToOne: false
      referencedRelation: "academic_rulesets"
      referencedColumns: ["id"]
    }
                  ]
                },"whatsapp_contacts": {
                  Row: {
                    "created_at": string,"display_name": string | null,"id": string,"institution_id": string,"phone": string,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name"?: string | null,"id"?: string,"institution_id": string,"phone": string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string | null,"id"?: string,"institution_id"?: string,"phone"?: string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "whatsapp_contacts_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"whatsapp_conversations": {
                  Row: {
                    "agent_id": string,"contact_id": string,"created_at": string,"id": string,"institution_id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agent_id"?: string,"contact_id": string,"created_at"?: string,"id"?: string,"institution_id": string,"title"?: string,"updated_at"?: string
                  }
                  Update: {
                    "agent_id"?: string,"contact_id"?: string,"created_at"?: string,"id"?: string,"institution_id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "whatsapp_conversations_contact_id_fkey"
      columns: ["contact_id"]
isOneToOne: false
      referencedRelation: "whatsapp_contacts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "whatsapp_conversations_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                },"whatsapp_messages": {
                  Row: {
                    "agent_id": string | null,"content": string,"conversation_id": string,"created_at": string,"id": string,"institution_id": string,"metadata": NonNullable<Json>,"role": Database["public"]['Enums']["message_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "agent_id"?: string | null,"content": string,"conversation_id": string,"created_at"?: string,"id"?: string,"institution_id": string,"metadata"?: NonNullable<Json>,"role": Database["public"]['Enums']["message_role"]
                  }
                  Update: {
                    "agent_id"?: string | null,"content"?: string,"conversation_id"?: string,"created_at"?: string,"id"?: string,"institution_id"?: string,"metadata"?: NonNullable<Json>,"role"?: Database["public"]['Enums']["message_role"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "whatsapp_messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "whatsapp_conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "whatsapp_messages_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_token": string }; Returns: string
                           },
"can_edit_document":
{ Args: { "p_doc": string }; Returns: boolean
                           },
"comment_document":
{ Args: { "p_comment": string,"p_doc": string }; Returns: undefined
                           },
"create_institution":
{ Args: { "p_name": string,"p_slug": string }; Returns: string
                           },
"current_aal":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"has_role":
{ Args: { "allowed": (Database["public"]['Enums']["app_role"])[],"target_institution": string }; Returns: boolean
                           },
"import_attainment":
{ Args: { "p_course": string,"p_results": Json,"p_session": string,"p_source_file": string,"p_students": number }; Returns: string
                           },
"is_member":
{ Args: { "target_institution": string }; Returns: boolean
                           },
"replace_course_mappings":
{ Args: { "p_course": string,"p_pairs": Json }; Returns: number
                           },
"review_document":
{ Args: { "p_comment"?: string,"p_decision": string,"p_doc": string,"p_version": number }; Returns: undefined
                           },
"search_knowledge":
{ Args: { "p_institution": string,"p_limit"?: number,"p_query": string }; Returns: {
              "chunk_id": string,"content": string,"rank": number,"source_id": string,"title": string
            }[]
                           },
"set_active_ruleset":
{ Args: { "p_institution": string,"p_ruleset": string }; Returns: undefined
                           },
"submit_document":
{ Args: { "p_comment"?: string,"p_doc": string }; Returns: undefined
                           },
"try_uuid":
{ Args: { "value": string }; Returns: string
                           },
"verify_ruleset":
{ Args: { "p_ruleset": string }; Returns: undefined
                           },
"withdraw_document":
{ Args: { "p_doc": string }; Returns: undefined
                           }
          }
          Enums: {
            "app_role": "owner"|"admin"|"qa_officer"|"programme_leader"|"lecturer"|"viewer","job_status": "queued"|"running"|"succeeded"|"failed","message_role": "user"|"assistant"|"system","record_status": "draft"|"in_review"|"approved"|"archived","ruleset_status": "draft_unverified"|"verified"|"retired"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "app_role": ["owner", "admin", "qa_officer", "programme_leader", "lecturer", "viewer"],"job_status": ["queued", "running", "succeeded", "failed"],"message_role": ["user", "assistant", "system"],"record_status": ["draft", "in_review", "approved", "archived"],"ruleset_status": ["draft_unverified", "verified", "retired"]
          }
        }
} as const
