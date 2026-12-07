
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
            "folders": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"parent_id": string | null,"project_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"parent_id"?: string | null,"project_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"parent_id"?: string | null,"project_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "folders_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "folders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "folders_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "project_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "folders_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "folders_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "shared_with_me"
      referencedColumns: ["project_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"created_at": string,"email": string,"first_name": string,"id": string,"last_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"created_at"?: string,"email": string,"first_name"?: string,"id": string,"last_name"?: string
                  }
                  Update: {
                    "avatar_url"?: string | null,"created_at"?: string,"email"?: string,"first_name"?: string,"id"?: string,"last_name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"programs": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "programs_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "programs_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"projects": {
                  Row: {
                    "client_contact_email": string | null,"client_contact_name": string | null,"client_name": string | null,"code": string,"cover_image_path": string | null,"created_at": string,"description": string | null,"id": string,"location_address": string | null,"location_city": string | null,"location_country": string | null,"location_lat": number | null,"location_lng": number | null,"name": string,"planned_finish_date": string | null,"program_id": string | null,"project_type": string | null,"sector": string | null,"stage": string | null,"start_date": string | null,"status": string,"status_date": string | null,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_contact_email"?: string | null,"client_contact_name"?: string | null,"client_name"?: string | null,"code": string,"cover_image_path"?: string | null,"created_at"?: string,"description"?: string | null,"id"?: string,"location_address"?: string | null,"location_city"?: string | null,"location_country"?: string | null,"location_lat"?: number | null,"location_lng"?: number | null,"name": string,"planned_finish_date"?: string | null,"program_id"?: string | null,"project_type"?: string | null,"sector"?: string | null,"stage"?: string | null,"start_date"?: string | null,"status"?: string,"status_date"?: string | null,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "client_contact_email"?: string | null,"client_contact_name"?: string | null,"client_name"?: string | null,"code"?: string,"cover_image_path"?: string | null,"created_at"?: string,"description"?: string | null,"id"?: string,"location_address"?: string | null,"location_city"?: string | null,"location_country"?: string | null,"location_lat"?: number | null,"location_lng"?: number | null,"name"?: string,"planned_finish_date"?: string | null,"program_id"?: string | null,"project_type"?: string | null,"sector"?: string | null,"stage"?: string | null,"start_date"?: string | null,"status"?: string,"status_date"?: string | null,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "projects_program_id_fkey"
      columns: ["program_id"]
isOneToOne: false
      referencedRelation: "programs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "projects_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "projects_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"schedule_shares": {
                  Row: {
                    "id": string,"schedule_id": string,"shared_at": string,"shared_by": string,"shared_with": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"schedule_id": string,"shared_at"?: string,"shared_by": string,"shared_with": string
                  }
                  Update: {
                    "id"?: string,"schedule_id"?: string,"shared_at"?: string,"shared_by"?: string,"shared_with"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "schedule_shares_schedule_id_fkey"
      columns: ["schedule_id"]
isOneToOne: false
      referencedRelation: "project_summaries"
      referencedColumns: ["current_schedule_id"]
    },{
      foreignKeyName: "schedule_shares_schedule_id_fkey"
      columns: ["schedule_id"]
isOneToOne: false
      referencedRelation: "schedule_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedule_shares_schedule_id_fkey"
      columns: ["schedule_id"]
isOneToOne: false
      referencedRelation: "schedules"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedule_shares_schedule_id_fkey"
      columns: ["schedule_id"]
isOneToOne: false
      referencedRelation: "shared_with_me"
      referencedColumns: ["schedule_id"]
    },{
      foreignKeyName: "schedule_shares_shared_by_fkey"
      columns: ["shared_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedule_shares_shared_by_fkey"
      columns: ["shared_by"]
isOneToOne: false
      referencedRelation: "shared_with_me"
      referencedColumns: ["shared_by_id"]
    },{
      foreignKeyName: "schedule_shares_shared_with_fkey"
      columns: ["shared_with"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedule_shares_shared_with_fkey"
      columns: ["shared_with"]
isOneToOne: false
      referencedRelation: "shared_with_me"
      referencedColumns: ["shared_by_id"]
    }
                  ]
                },"schedules": {
                  Row: {
                    "activity_count": number,"archived_at": string | null,"baseline": string,"calculation_mode": string,"code": string | null,"copied_from_id": string | null,"created_at": string,"data_file_path": string | null,"data_revision": number,"folder_id": string | null,"id": string,"import_mapping": Json | null,"import_report": Json | null,"is_current": boolean,"lock_expires_at": string | null,"locked_at": string | null,"locked_by": string | null,"name": string,"notes": string | null,"parser_version": string | null,"project_id": string,"source": string,"source_file_name": string | null,"source_file_path": string | null,"source_file_sha256": string | null,"source_file_size": number | null,"source_format": string | null,"source_project_code": string | null,"status_date": string | null,"update_number": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activity_count"?: number,"archived_at"?: string | null,"baseline"?: string,"calculation_mode"?: string,"code"?: string | null,"copied_from_id"?: string | null,"created_at"?: string,"data_file_path"?: string | null,"data_revision"?: number,"folder_id"?: string | null,"id"?: string,"import_mapping"?: Json | null,"import_report"?: Json | null,"is_current"?: boolean,"lock_expires_at"?: string | null,"locked_at"?: string | null,"locked_by"?: string | null,"name": string,"notes"?: string | null,"parser_version"?: string | null,"project_id": string,"source": string,"source_file_name"?: string | null,"source_file_path"?: string | null,"source_file_sha256"?: string | null,"source_file_size"?: number | null,"source_format"?: string | null,"source_project_code"?: string | null,"status_date"?: string | null,"update_number"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "activity_count"?: number,"archived_at"?: string | null,"baseline"?: string,"calculation_mode"?: string,"code"?: string | null,"copied_from_id"?: string | null,"created_at"?: string,"data_file_path"?: string | null,"data_revision"?: number,"folder_id"?: string | null,"id"?: string,"import_mapping"?: Json | null,"import_report"?: Json | null,"is_current"?: boolean,"lock_expires_at"?: string | null,"locked_at"?: string | null,"locked_by"?: string | null,"name"?: string,"notes"?: string | null,"parser_version"?: string | null,"project_id"?: string,"source"?: string,"source_file_name"?: string | null,"source_file_path"?: string | null,"source_file_sha256"?: string | null,"source_file_size"?: number | null,"source_format"?: string | null,"source_project_code"?: string | null,"status_date"?: string | null,"update_number"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "schedules_copied_from_id_fkey"
      columns: ["copied_from_id"]
isOneToOne: false
      referencedRelation: "project_summaries"
      referencedColumns: ["current_schedule_id"]
    },{
      foreignKeyName: "schedules_copied_from_id_fkey"
      columns: ["copied_from_id"]
isOneToOne: false
      referencedRelation: "schedule_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedules_copied_from_id_fkey"
      columns: ["copied_from_id"]
isOneToOne: false
      referencedRelation: "schedules"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedules_copied_from_id_fkey"
      columns: ["copied_from_id"]
isOneToOne: false
      referencedRelation: "shared_with_me"
      referencedColumns: ["schedule_id"]
    },{
      foreignKeyName: "schedules_folder_id_fkey"
      columns: ["folder_id"]
isOneToOne: false
      referencedRelation: "folders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedules_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "project_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedules_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedules_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "shared_with_me"
      referencedColumns: ["project_id"]
    }
                  ]
                },"subscriptions": {
                  Row: {
                    "plan": string,"trial_ends_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "plan"?: string,"trial_ends_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "plan"?: string,"trial_ends_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "shared_with_me"
      referencedColumns: ["shared_by_id"]
    }
                  ]
                },"tasks": {
                  Row: {
                    "assignee_id": string,"created_at": string,"done": boolean,"due_date": string | null,"id": string,"project_id": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_id": string,"created_at"?: string,"done"?: boolean,"due_date"?: string | null,"id"?: string,"project_id"?: string | null,"title": string
                  }
                  Update: {
                    "assignee_id"?: string,"created_at"?: string,"done"?: boolean,"due_date"?: string | null,"id"?: string,"project_id"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tasks_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "shared_with_me"
      referencedColumns: ["shared_by_id"]
    },{
      foreignKeyName: "tasks_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "project_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "shared_with_me"
      referencedColumns: ["project_id"]
    }
                  ]
                },"workspace_invitations": {
                  Row: {
                    "accepted_at": string | null,"created_at": string,"email": string,"id": string,"invited_by": string | null,"revoked_at": string | null,"role": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"created_at"?: string,"email": string,"id"?: string,"invited_by"?: string | null,"revoked_at"?: string | null,"role": string,"workspace_id": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"created_at"?: string,"email"?: string,"id"?: string,"invited_by"?: string | null,"revoked_at"?: string | null,"role"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspace_invitations_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "workspace_invitations_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "shared_with_me"
      referencedColumns: ["shared_by_id"]
    },{
      foreignKeyName: "workspace_invitations_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "workspace_invitations_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspace_members": {
                  Row: {
                    "joined_at": string,"role": string,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "joined_at"?: string,"role": string,"user_id": string,"workspace_id": string
                  }
                  Update: {
                    "joined_at"?: string,"role"?: string,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspace_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "workspace_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "shared_with_me"
      referencedColumns: ["shared_by_id"]
    },{
      foreignKeyName: "workspace_members_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "workspace_members_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspaces": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"kind": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"kind": string,"name": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspaces_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "workspaces_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "shared_with_me"
      referencedColumns: ["shared_by_id"]
    }
                  ]
                }
          }
          Views: {
            "project_summaries": {
                  Row: {
                    "client_contact_email": string | null,"client_contact_name": string | null,"client_name": string | null,"code": string | null,"cover_image_path": string | null,"created_at": string | null,"current_schedule_id": string | null,"current_schedule_name": string | null,"description": string | null,"id": string | null,"location_address": string | null,"location_city": string | null,"location_country": string | null,"location_lat": number | null,"location_lng": number | null,"name": string | null,"planned_finish_date": string | null,"program_id": string | null,"program_name": string | null,"project_type": string | null,"schedule_count": number | null,"sector": string | null,"stage": string | null,"start_date": string | null,"status": string | null,"status_date": string | null,"total_schedule_count": number | null,"updated_at": string | null,"workspace_id": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "projects_program_id_fkey"
      columns: ["program_id"]
isOneToOne: false
      referencedRelation: "programs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "projects_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "projects_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"schedule_items": {
                  Row: {
                    "activity_count": number | null,"archived_at": string | null,"baseline": string | null,"calculation_mode": string | null,"code": string | null,"copied_from_id": string | null,"created_at": string | null,"data_revision": number | null,"folder_id": string | null,"has_import_mapping": boolean | null,"has_import_report": boolean | null,"has_schedule_data": boolean | null,"id": string | null,"is_current": boolean | null,"lock_expires_at": string | null,"locked_at": string | null,"locked_by": string | null,"locked_by_name": string | null,"name": string | null,"notes": string | null,"project_id": string | null,"source": string | null,"source_file_name": string | null,"source_format": string | null,"status_date": string | null,"update_number": number | null,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "activity_count"?: number | null,"archived_at"?: string | null,"baseline"?: string | null,"calculation_mode"?: string | null,"code"?: string | null,"copied_from_id"?: string | null,"created_at"?: string | null,"data_revision"?: number | null,"folder_id"?: string | null,"has_import_mapping"?: never,"has_import_report"?: never,"has_schedule_data"?: never,"id"?: string | null,"is_current"?: boolean | null,"lock_expires_at"?: never,"locked_at"?: never,"locked_by"?: never,"locked_by_name"?: never,"name"?: string | null,"notes"?: string | null,"project_id"?: string | null,"source"?: string | null,"source_file_name"?: string | null,"source_format"?: string | null,"status_date"?: string | null,"update_number"?: number | null,"updated_at"?: string | null
                         }
                        Update: {
                           "activity_count"?: number | null,"archived_at"?: string | null,"baseline"?: string | null,"calculation_mode"?: string | null,"code"?: string | null,"copied_from_id"?: string | null,"created_at"?: string | null,"data_revision"?: number | null,"folder_id"?: string | null,"has_import_mapping"?: never,"has_import_report"?: never,"has_schedule_data"?: never,"id"?: string | null,"is_current"?: boolean | null,"lock_expires_at"?: never,"locked_at"?: never,"locked_by"?: never,"locked_by_name"?: never,"name"?: string | null,"notes"?: string | null,"project_id"?: string | null,"source"?: string | null,"source_file_name"?: string | null,"source_format"?: string | null,"status_date"?: string | null,"update_number"?: number | null,"updated_at"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "schedules_copied_from_id_fkey"
      columns: ["copied_from_id"]
isOneToOne: false
      referencedRelation: "project_summaries"
      referencedColumns: ["current_schedule_id"]
    },{
      foreignKeyName: "schedules_copied_from_id_fkey"
      columns: ["copied_from_id"]
isOneToOne: false
      referencedRelation: "schedule_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedules_copied_from_id_fkey"
      columns: ["copied_from_id"]
isOneToOne: false
      referencedRelation: "schedules"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedules_copied_from_id_fkey"
      columns: ["copied_from_id"]
isOneToOne: false
      referencedRelation: "shared_with_me"
      referencedColumns: ["schedule_id"]
    },{
      foreignKeyName: "schedules_folder_id_fkey"
      columns: ["folder_id"]
isOneToOne: false
      referencedRelation: "folders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedules_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "project_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedules_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedules_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "shared_with_me"
      referencedColumns: ["project_id"]
    }
                  ]
                },"shared_with_me": {
                  Row: {
                    "project_id": string | null,"project_name": string | null,"schedule_id": string | null,"schedule_name": string | null,"share_id": string | null,"shared_at": string | null,"shared_by_avatar_url": string | null,"shared_by_first_name": string | null,"shared_by_id": string | null,"shared_by_last_name": string | null,"status_date": string | null,"workspace_id": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "projects_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspace_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "projects_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspace_summaries": {
                  Row: {
                    "created_at": string | null,"created_by": string | null,"id": string | null,"kind": string | null,"my_role": string | null,"name": string | null,"project_count": number | null
                  }
                  ComputedFields: never
                  Insert: {
                           "created_at"?: string | null,"created_by"?: string | null,"id"?: string | null,"kind"?: string | null,"my_role"?: never,"name"?: string | null,"project_count"?: never
                         }
                        Update: {
                           "created_at"?: string | null,"created_by"?: string | null,"id"?: string | null,"kind"?: string | null,"my_role"?: never,"name"?: string | null,"project_count"?: never
                         }
                        Relationships: [
                    {
      foreignKeyName: "workspaces_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "workspaces_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "shared_with_me"
      referencedColumns: ["shared_by_id"]
    }
                  ]
                }
          }
          Functions: {
            "account_by_email":
{ Args: { "p_email": string }; Returns: {
              "confirmed": boolean,"user_id": string
            }[]
                           },
"acquire_schedule_lock":
{ Args: { "p_schedule_id": string }; Returns: {
              "expires_at": string,"locked_at": string,"user_id": string,"user_name": string
            }[]
                           },
"copy_schedule":
{ Args: { "p_code": string,"p_data_file_path": string,"p_folder_id": string,"p_keep_source_folder": boolean,"p_name": string,"p_new_schedule_id": string,"p_schedule_id": string,"p_source_file_path": string }; Returns: string
                           },
"create_folder":
{ Args: { "p_name": string,"p_parent_id": string,"p_project_id": string }; Returns: {
              "created_at": string,"id": string,"name": string,"parent_id": string,"project_id": string
            }[]
                           },
"create_program":
{ Args: { "p_name": string,"p_workspace_id": string }; Returns: {
              "created_at": string,"id": string,"name": string,"workspace_id": string
            }[]
                           },
"create_team_workspace":
{ Args: { "p_name": string }; Returns: {
              "created_at": string | null,
"created_by": string | null,
"id": string | null,
"kind": string | null,
"my_role": string | null,
"name": string | null,
"project_count": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "workspace_summaries"
        isOneToOne: true
        isSetofReturn: false
      } },
"delete_folder":
{ Args: { "p_folder_id": string }; Returns: undefined
                           },
"delete_program":
{ Args: { "p_program_id": string }; Returns: undefined
                           },
"delete_project":
{ Args: { "p_project_id": string }; Returns: {
              "bucket": string,"path": string
            }[]
                           },
"delete_schedules":
{ Args: { "p_schedule_ids": (string)[] }; Returns: {
              "bucket": string,"path": string
            }[]
                           },
"force_release_schedule_lock":
{ Args: { "p_schedule_id": string }; Returns: undefined
                           },
"is_project_code_available":
{ Args: { "p_code": string,"p_workspace_id": string }; Returns: boolean
                           },
"materialize_schedule_data":
{ Args: { "p_activity_count": number,"p_calculation_mode": string,"p_data_file_path": string,"p_schedule_id": string }; Returns: number
                           },
"move_schedules_to_folder":
{ Args: { "p_folder_id": string,"p_schedule_ids": (string)[] }; Returns: undefined
                           },
"release_schedule_lock":
{ Args: { "p_schedule_id": string }; Returns: undefined
                           },
"remove_member":
{ Args: { "p_user_id": string,"p_workspace_id": string }; Returns: undefined
                           },
"rename_folder":
{ Args: { "p_folder_id": string,"p_name": string }; Returns: {
              "created_at": string,"id": string,"name": string,"parent_id": string,"project_id": string
            }[]
                           },
"rename_program":
{ Args: { "p_name": string,"p_program_id": string }; Returns: {
              "created_at": string,"id": string,"name": string,"workspace_id": string
            }[]
                           },
"renew_schedule_lock":
{ Args: { "p_schedule_id": string }; Returns: {
              "expires_at": string,"locked_at": string,"user_id": string,"user_name": string
            }[]
                           },
"save_invitation":
{ Args: { "p_email": string,"p_invited_by": string,"p_role": string,"p_user_id": string,"p_workspace_id": string }; Returns: string
                           },
"save_schedule_data":
{ Args: { "p_activity_count": number,"p_calculation_mode": string,"p_data_file_path": string,"p_expected_revision": number,"p_schedule_id": string,"p_status_date": string }; Returns: {
              "data_revision": number,"previous_data_file_path": string
            }[]
                           },
"set_current_schedule":
{ Args: { "p_schedule_id": string }; Returns: undefined
                           },
"set_schedules_archived":
{ Args: { "p_archived": boolean,"p_schedule_ids": (string)[] }; Returns: undefined
                           },
"start_schedule_update":
{ Args: { "p_code": string,"p_data_file_path": string,"p_make_current": boolean,"p_name": string,"p_new_schedule_id": string,"p_schedule_id": string,"p_source_file_path": string,"p_status_date": string,"p_update_number": number }; Returns: string
                           },
"update_member_role":
{ Args: { "p_role": string,"p_user_id": string,"p_workspace_id": string }; Returns: undefined
                           },
"update_schedule_details":
{ Args: { "p_baseline": string,"p_code": string,"p_name": string,"p_notes": string,"p_schedule_id": string,"p_status_date": string,"p_update_number": number }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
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
            
          }
        }
} as const
