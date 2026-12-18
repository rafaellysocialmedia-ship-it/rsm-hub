import type { CommercialProposal, ClientRequest, ExitDetails, MeetingRecap, RequestMessage } from "@/lib/plan-completion";
import type { OnboardingStep, ReportDraft, MonthlyReport } from "@/lib/client-experience";
import type { RetentionAccount, RetentionAction, RetentionSettings, ContactLog } from "@/lib/retention";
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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      agency_brand: {
        Row: {
          id: number
          agency_name: string
          logo_light_url: string | null
          logo_dark_url: string | null
          favicon_url: string | null
          color_base: string
          color_accent: string
          font_family: string
          email_signature: string | null
          whatsapp_support: string | null
          email_from_name: string
          email_from_address: string
          email_reply_to: string | null
          portal_domain: string | null
          portal_domain_active: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: number
          agency_name?: string
          logo_light_url?: string | null
          logo_dark_url?: string | null
          favicon_url?: string | null
          color_base?: string
          color_accent?: string
          font_family?: string
          email_signature?: string | null
          whatsapp_support?: string | null
          email_from_name?: string
          email_from_address?: string
          email_reply_to?: string | null
          portal_domain?: string | null
          portal_domain_active?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: number
          agency_name?: string
          logo_light_url?: string | null
          logo_dark_url?: string | null
          favicon_url?: string | null
          color_base?: string
          color_accent?: string
          font_family?: string
          email_signature?: string | null
          whatsapp_support?: string | null
          email_from_name?: string
          email_from_address?: string
          email_reply_to?: string | null
          portal_domain?: string | null
          portal_domain_active?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      navigation_preferences: {Row:{user_id:string;sidebar_open:boolean;favorites:Json;calendar_density:string;calendar_filters_open:boolean};Insert:{user_id:string;sidebar_open?:boolean;favorites?:Json;calendar_density?:string;calendar_filters_open?:boolean};Update:{sidebar_open?:boolean;favorites?:Json;calendar_density?:string;calendar_filters_open?:boolean};Relationships:[]};
      approval_links: {Row:{id:string;kind:"post"|"month";client_id:string|null;month:string|null;post_id:string|null;revision:number|null;expires_at:string;revoked_at:string|null;created_at:string;created_by:string;token_hash:string};Insert:never;Update:{revoked_at?:string};Relationships:[]};
      approval_sends: {Row:{id:string;client_id:string;month:string;link_id:string|null;channel:"email"|"whatsapp";kind:"send"|"reminder";post_ids:string[];recipient:string|null;message:string|null;sent_by:string|null;sent_at:string;team_reminded_at:string|null;client_reminded_at:string|null};Insert:never;Update:never;Relationships:[]};
      client_approvers: {Row:{id:string;client_id:string;name:string;whatsapp:string|null;created_at:string;created_by:string|null};Insert:{client_id:string;name:string;whatsapp?:string|null};Update:{name?:string;whatsapp?:string|null};Relationships:[]};
      instagram_connections: {Row:{id:string;client_id:string;ig_user_id:string;username:string|null;name:string|null;account_type:string|null;profile_picture_url:string|null;followers_count:number|null;media_count:number|null;status:"active"|"expired"|"error"|"disconnected";last_error:string|null;token_expires_at:string|null;token_refreshed_at:string|null;connected_by:string|null;connected_at:string;last_sync_at:string|null;backfill_done:boolean;alerted_at:string|null};Insert:never;Update:never;Relationships:[]};
      instagram_media: {Row:{id:string;connection_id:string;client_id:string;post_id:string|null;link_status:"linked"|"suggested"|"external";link_source:string|null;suggested_post_id:string|null;media_type:string|null;media_product_type:string|null;caption:string|null;permalink:string|null;thumbnail_url:string|null;posted_at:string|null;metrics:Json;metrics_updated_at:string|null;next_sync_at:string|null;created_at:string};Insert:never;Update:never;Relationships:[]};
      client_ad_accounts: {Row:{id:string;client_id:string;ad_account_id:string;name:string|null;currency:string|null;active:boolean;created_by:string|null;created_at:string};Insert:{client_id:string;ad_account_id:string;name?:string|null;currency?:string|null;active?:boolean};Update:{client_id?:string;name?:string|null;currency?:string|null;active?:boolean};Relationships:[]};
      meta_ads_daily: {Row:{client_id:string;ad_account_id:string;campaign_id:string;campaign_name:string|null;campaign_status:string|null;date:string;spend:number;reach:number;impressions:number;clicks:number;leads:number;updated_at:string};Insert:never;Update:never;Relationships:[]};
      client_reports: {Row:{id:string;client_id:string;report_month:string;status:"draft"|"reviewed"|"sent";data:Json;comment:string;next_step:string;hidden_sections:string[];generated_at:string;generated_by:string|null;reviewed_at:string|null;reviewed_by:string|null;sent_at:string|null;sent_by:string|null;sent_channels:string[];first_opened_at:string|null;last_opened_at:string|null;open_count:number;updated_at:string};Insert:never;Update:never;Relationships:[]};
      instagram_account_daily: {Row:{connection_id:string;client_id:string;day:string;followers:number|null;reach:number|null;views:number|null;profile_views:number|null;updated_at:string};Insert:never;Update:never;Relationships:[]};
      meeting_recaps: { Row: MeetingRecap; Insert: Pick<MeetingRecap,"meeting_id"|"summary"> & Partial<MeetingRecap>; Update: Partial<MeetingRecap>; Relationships: [] };
      client_request_messages: { Row: RequestMessage; Insert: Pick<RequestMessage,"request_id"|"body"> & Partial<RequestMessage>; Update: Partial<RequestMessage>; Relationships: [] };

      commercial_proposals: { Row: CommercialProposal; Insert: Pick<CommercialProposal,"prospect_name"|"plan"|"amount"|"start_date"|"first_due_date"> & Partial<CommercialProposal>; Update: Partial<CommercialProposal>; Relationships: [] };
      client_requests: { Row: ClientRequest; Insert: Pick<ClientRequest,"client_id"|"title"|"description"> & Partial<ClientRequest>; Update: Partial<ClientRequest>; Relationships: [] };
      client_exit_details: { Row: ExitDetails; Insert: Pick<ExitDetails,"client_id"> & Partial<ExitDetails>; Update: Partial<ExitDetails>; Relationships: [] };

      client_onboarding_steps: { Row: OnboardingStep; Insert: Pick<OnboardingStep,"client_id"|"step_key"> & Partial<OnboardingStep>; Update: Partial<OnboardingStep>; Relationships: [] };
      client_report_drafts: { Row: ReportDraft; Insert: Pick<ReportDraft,"client_id"|"report_month"> & Partial<ReportDraft>; Update: Partial<ReportDraft>; Relationships: [] };
      client_monthly_reports: { Row: MonthlyReport; Insert: Pick<MonthlyReport,"client_id"|"report_month"|"analysis"|"metrics"> & Partial<MonthlyReport>; Update: Partial<MonthlyReport>; Relationships: [] };

      client_retention_settings: { Row: RetentionSettings; Insert: Pick<RetentionSettings,"client_id"> & Partial<RetentionSettings>; Update: Partial<RetentionSettings>; Relationships: [] };
      client_contact_log: { Row: ContactLog; Insert: Pick<ContactLog,"client_id"|"contact_date"|"channel"|"summary"> & Partial<ContactLog>; Update: Partial<ContactLog>; Relationships: [] };
      retention_actions: { Row: RetentionAction; Insert: Pick<RetentionAction,"client_id"|"title"|"due_date"> & Partial<RetentionAction>; Update: Partial<RetentionAction>; Relationships: [] };

      client_strategies: {
        Row: { client_id: string; fields: Json; updated_at: string };
        Insert: { client_id: string; fields?: Json; updated_at?: string };
        Update: { client_id?: string; fields?: Json; updated_at?: string };
        Relationships: [];
      };
      _vault_master: {
        Row: {
          created_at: string
          id: number
          key: string
        }
        Insert: {
          created_at?: string
          id?: number
          key: string
        }
        Update: {
          created_at?: string
          id?: number
          key?: string
        }
        Relationships: []
      }
      ai_messages: {
        Row: {
          content: Json
          created_at: string
          id: string
          role: string
          thread_id: string
          user_id: string
        }
        Insert: {
          content: Json
          created_at?: string
          id?: string
          role: string
          thread_id: string
          user_id: string
        }
        Update: {
          content?: Json
          created_at?: string
          id?: string
          role?: string
          thread_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "ai_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_threads: {
        Row: {
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      app_modules: {
        Row: {
          created_at: string
          icon: string | null
          is_active: boolean
          key: string
          label: string
          parent_key: string | null
          route: string | null
          sector_key: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          icon?: string | null
          is_active?: boolean
          key: string
          label: string
          parent_key?: string | null
          route?: string | null
          sector_key?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          icon?: string | null
          is_active?: boolean
          key?: string
          label?: string
          parent_key?: string | null
          route?: string | null
          sector_key?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_modules_parent_key_fkey"
            columns: ["parent_key"]
            isOneToOne: false
            referencedRelation: "app_modules"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "app_modules_sector_key_fkey"
            columns: ["sector_key"]
            isOneToOne: false
            referencedRelation: "app_sectors"
            referencedColumns: ["key"]
          },
        ]
      }
      app_permissions: {
        Row: {
          action: string
          created_at: string
          id: string
          label: string | null
          module_key: string
        }
        Insert: {
          action: string
          created_at?: string
          id?: string
          label?: string | null
          module_key: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          label?: string | null
          module_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_permissions_module_key_fkey"
            columns: ["module_key"]
            isOneToOne: false
            referencedRelation: "app_modules"
            referencedColumns: ["key"]
          },
        ]
      }
      app_role_permissions: {
        Row: {
          created_at: string
          id: string
          permission_id: string
          role_key: string
        }
        Insert: {
          created_at?: string
          id?: string
          permission_id: string
          role_key: string
        }
        Update: {
          created_at?: string
          id?: string
          permission_id?: string
          role_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_role_permissions_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "app_permissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_role_permissions_role_key_fkey"
            columns: ["role_key"]
            isOneToOne: false
            referencedRelation: "app_roles"
            referencedColumns: ["key"]
          },
        ]
      }
      app_roles: {
        Row: {
          created_at: string
          description: string | null
          is_system: boolean
          key: string
          label: string
          legacy_role: Database["public"]["Enums"]["app_role"] | null
          sector_key: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          is_system?: boolean
          key: string
          label: string
          legacy_role?: Database["public"]["Enums"]["app_role"] | null
          sector_key?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          is_system?: boolean
          key?: string
          label?: string
          legacy_role?: Database["public"]["Enums"]["app_role"] | null
          sector_key?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_roles_sector_key_fkey"
            columns: ["sector_key"]
            isOneToOne: false
            referencedRelation: "app_sectors"
            referencedColumns: ["key"]
          },
        ]
      }
      app_sectors: {
        Row: {
          created_at: string
          description: string | null
          key: string
          label: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          key: string
          label: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          key?: string
          label?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      briefing_template: {
        Row: {
          created_at: string
          id: string
          name: string
          sections: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          name?: string
          sections?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          sections?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      briefings: {
        Row: {
          client_id: string | null
          created_at: string
          created_by: string | null
          id: string
          meeting_date: string | null
          notes: string | null
          sections: Json
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          meeting_date?: string | null
          notes?: string | null
          sections?: Json
          status?: string
          title?: string
          updated_at?: string
        }
        Update: {
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          meeting_date?: string | null
          notes?: string | null
          sections?: Json
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "briefings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_accounts: {
        Row: {
          category: string
          client_id: string
          created_at: string
          created_by: string | null
          id: string
          identifier: string | null
          notes: string | null
          platform: string
          updated_at: string
          url: string | null
        }
        Insert: {
          category: string
          client_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          identifier?: string | null
          notes?: string | null
          platform: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          category?: string
          client_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          identifier?: string | null
          notes?: string | null
          platform?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_accounts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_baselines: {
        Row: {
          avg_comments: number
          avg_impressions: number
          avg_likes: number
          avg_reach: number
          avg_saves: number
          avg_shares: number
          captured_at: string
          client_id: string
          created_at: string
          created_by: string | null
          engagement_rate: number
          followers: number
          id: string
          network: string
          notes: string | null
          screenshot_path: string | null
          updated_at: string
        }
        Insert: {
          avg_comments?: number
          avg_impressions?: number
          avg_likes?: number
          avg_reach?: number
          avg_saves?: number
          avg_shares?: number
          captured_at?: string
          client_id: string
          created_at?: string
          created_by?: string | null
          engagement_rate?: number
          followers?: number
          id?: string
          network?: string
          notes?: string | null
          screenshot_path?: string | null
          updated_at?: string
        }
        Update: {
          avg_comments?: number
          avg_impressions?: number
          avg_likes?: number
          avg_reach?: number
          avg_saves?: number
          avg_shares?: number
          captured_at?: string
          client_id?: string
          created_at?: string
          created_by?: string | null
          engagement_rate?: number
          followers?: number
          id?: string
          network?: string
          notes?: string | null
          screenshot_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_baselines_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_contracts: {
        Row: {
          signed_url: string | null
          signature_provider: string | null
          client_id: string
          created_at: string
          created_by: string | null
          expires_at: string | null
          file_name: string | null
          id: string
          mime_type: string | null
          notes: string | null
          signed_at: string | null
          size_bytes: number | null
          status: string
          storage_path: string | null
          title: string
          updated_at: string
        }
        Insert: {
          signed_url?: string | null
          signature_provider?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          file_name?: string | null
          id?: string
          mime_type?: string | null
          notes?: string | null
          signed_at?: string | null
          size_bytes?: number | null
          status?: string
          storage_path?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          signed_url?: string | null
          signature_provider?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          file_name?: string | null
          id?: string
          mime_type?: string | null
          notes?: string | null
          signed_at?: string | null
          size_bytes?: number | null
          status?: string
          storage_path?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_contracts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_digital_assets: {
        Row: {
          asset_type: string
          category: string | null
          client_id: string
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          identifier: string | null
          label: string | null
          notes: string | null
          owner_id: string | null
          provider: string | null
          status: string
          updated_at: string
          url: string | null
          username: string | null
          visible_to_client: boolean
        }
        Insert: {
          asset_type: string
          category?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          identifier?: string | null
          label?: string | null
          notes?: string | null
          owner_id?: string | null
          provider?: string | null
          status?: string
          updated_at?: string
          url?: string | null
          username?: string | null
          visible_to_client?: boolean
        }
        Update: {
          asset_type?: string
          category?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          identifier?: string | null
          label?: string | null
          notes?: string | null
          owner_id?: string | null
          provider?: string | null
          status?: string
          updated_at?: string
          url?: string | null
          username?: string | null
          visible_to_client?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "client_digital_assets_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_integrations: {
        Row: {
          client_id: string
          config: Json
          created_at: string
          id: string
          notes: string | null
          provider: string
          status: string
          updated_at: string
        }
        Insert: {
          client_id: string
          config?: Json
          created_at?: string
          id?: string
          notes?: string | null
          provider: string
          status?: string
          updated_at?: string
        }
        Update: {
          client_id?: string
          config?: Json
          created_at?: string
          id?: string
          notes?: string | null
          provider?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_integrations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_internal_messages: {
        Row: {
          attachments: Json
          author_id: string
          client_id: string
          content: string
          created_at: string
          id: string
          mentions: string[]
          updated_at: string
        }
        Insert: {
          attachments?: Json
          author_id: string
          client_id: string
          content: string
          created_at?: string
          id?: string
          mentions?: string[]
          updated_at?: string
        }
        Update: {
          attachments?: Json
          author_id?: string
          client_id?: string
          content?: string
          created_at?: string
          id?: string
          mentions?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_internal_messages_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_journey_events: {
        Row: {
          changed_by: string | null
          client_id: string
          created_at: string
          id: string
          note: string | null
          stage: Database["public"]["Enums"]["client_journey_stage"]
        }
        Insert: {
          changed_by?: string | null
          client_id: string
          created_at?: string
          id?: string
          note?: string | null
          stage: Database["public"]["Enums"]["client_journey_stage"]
        }
        Update: {
          changed_by?: string | null
          client_id?: string
          created_at?: string
          id?: string
          note?: string | null
          stage?: Database["public"]["Enums"]["client_journey_stage"]
        }
        Relationships: [
          {
            foreignKeyName: "client_journey_events_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_portal_settings: {
        Row: {
          can_view_finance: boolean
          can_upload_materials: boolean
          require_login_to_approve: boolean
          reminder_email_enabled: boolean
          approval_message: string | null
          report_message: string | null

          can_approve: boolean
          can_comment: boolean
          can_request_changes: boolean
          can_view_captions: boolean
          can_view_comments: boolean
          can_view_history: boolean
          can_view_media: boolean
          can_view_posts: boolean
          client_id: string
          updated_at: string
          updated_by: string | null
          visible_statuses: string[]
        }
        Insert: {
          can_view_finance?: boolean
          can_upload_materials?: boolean
          require_login_to_approve?: boolean
          reminder_email_enabled?: boolean
          approval_message?: string | null
          report_message?: string | null

          can_approve?: boolean
          can_comment?: boolean
          can_request_changes?: boolean
          can_view_captions?: boolean
          can_view_comments?: boolean
          can_view_history?: boolean
          can_view_media?: boolean
          can_view_posts?: boolean
          client_id: string
          updated_at?: string
          updated_by?: string | null
          visible_statuses?: string[]
        }
        Update: {
          can_view_finance?: boolean
          can_upload_materials?: boolean
          require_login_to_approve?: boolean
          reminder_email_enabled?: boolean
          approval_message?: string | null
          report_message?: string | null

          can_approve?: boolean
          can_comment?: boolean
          can_request_changes?: boolean
          can_view_captions?: boolean
          can_view_comments?: boolean
          can_view_history?: boolean
          can_view_media?: boolean
          can_view_posts?: boolean
          client_id?: string
          updated_at?: string
          updated_by?: string | null
          visible_statuses?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "client_portal_settings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_post_ledger: {
        Row: {
          adjustment: number
          adjustment_note: string | null
          balance: number
          client_id: string
          closed_at: string | null
          contracted: number
          created_at: string
          id: string
          month: number
          notes: string | null
          previous_balance: number
          updated_at: string
          used: number
          year: number
        }
        Insert: {
          adjustment?: number
          adjustment_note?: string | null
          balance?: number
          client_id: string
          closed_at?: string | null
          contracted?: number
          created_at?: string
          id?: string
          month: number
          notes?: string | null
          previous_balance?: number
          updated_at?: string
          used?: number
          year: number
        }
        Update: {
          adjustment?: number
          adjustment_note?: string | null
          balance?: number
          client_id?: string
          closed_at?: string | null
          contracted?: number
          created_at?: string
          id?: string
          month?: number
          notes?: string | null
          previous_balance?: number
          updated_at?: string
          used?: number
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "client_post_ledger_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_section_visibility: {
        Row: {
          client_id: string | null
          created_at: string
          id: string
          section_key: string
          sectors: string[]
          updated_at: string
        }
        Insert: {
          client_id?: string | null
          created_at?: string
          id?: string
          section_key: string
          sectors?: string[]
          updated_at?: string
        }
        Update: {
          client_id?: string | null
          created_at?: string
          id?: string
          section_key?: string
          sectors?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_section_visibility_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_services: {
        Row: {
          amount: number | null
          auto_billing: boolean
          billing_day: number | null
          client_id: string
          created_at: string
          created_by: string | null
          id: string
          label: string | null
          last_billed_on: string | null
          notes: string | null
          service_key: string
          situation: string
          start_date: string | null
          updated_at: string
        }
        Insert: {
          amount?: number | null
          auto_billing?: boolean
          billing_day?: number | null
          client_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string | null
          last_billed_on?: string | null
          notes?: string | null
          service_key: string
          situation?: string
          start_date?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number | null
          auto_billing?: boolean
          billing_day?: number | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string | null
          last_billed_on?: string | null
          notes?: string | null
          service_key?: string
          situation?: string
          start_date?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_services_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_team_members: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          role_label: string
          updated_at: string
          user_id: string
        }
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          role_label: string
          updated_at?: string
          user_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          role_label?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_team_members_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_timeline: {
        Row: {
          actor_id: string | null
          client_id: string
          created_at: string
          detail: string | null
          event_type: string
          id: string
          metadata: Json | null
          title: string
          visibility: string
        }
        Insert: {
          actor_id?: string | null
          client_id: string
          created_at?: string
          detail?: string | null
          event_type: string
          id?: string
          metadata?: Json | null
          title: string
          visibility?: string
        }
        Update: {
          actor_id?: string | null
          client_id?: string
          created_at?: string
          detail?: string | null
          event_type?: string
          id?: string
          metadata?: Json | null
          title?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_timeline_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          instagram_handle: string | null
          onboarding_open: boolean
          planned_hours_month: number | null
          format_quotas: Json
          churned: boolean
          is_internal: boolean
          churn_date: string | null
          churn_reason: string | null
          churn_notes: string | null
          account_manager_id: string | null
          address: string | null
          city: string | null
          calendar_label_color: string | null
          cnpj: string | null
          company_size: string | null
          created_at: string
          created_by: string | null
          editorial_deadline: string | null
          email: string | null
          id: string
          journey_stage: Database["public"]["Enums"]["client_journey_stage"]
          journey_updated_at: string
          legal_name: string | null
          logo_url: string | null
          monthly_post_quota: number | null
          name: string
          notes: string | null
          phone: string | null
          plan: string | null
          profile_project_deadline: string | null
          responsible: string | null
          responsible_role: string | null
          segment: string | null
          social_manager_id: string | null
          start_date: string | null
          state: string | null
          state_registration: string | null
          status: Database["public"]["Enums"]["client_status"]
          trade_name: string | null
          traffic_manager_id: string | null
          updated_at: string
          user_id: string | null
          whatsapp: string | null
          zip_code: string | null
        }
        Insert: {
          instagram_handle?: string | null
          onboarding_open?: boolean
          planned_hours_month?: number | null
          format_quotas?: Json
          churned?: boolean
          is_internal?: boolean
          churn_date?: string | null
          churn_reason?: string | null
          churn_notes?: string | null
          account_manager_id?: string | null
          address?: string | null
          city?: string | null
          calendar_label_color?: string | null
          cnpj?: string | null
          company_size?: string | null
          created_at?: string
          created_by?: string | null
          editorial_deadline?: string | null
          email?: string | null
          id?: string
          journey_stage?: Database["public"]["Enums"]["client_journey_stage"]
          journey_updated_at?: string
          legal_name?: string | null
          logo_url?: string | null
          monthly_post_quota?: number | null
          name: string
          notes?: string | null
          phone?: string | null
          plan?: string | null
          profile_project_deadline?: string | null
          responsible?: string | null
          responsible_role?: string | null
          segment?: string | null
          social_manager_id?: string | null
          start_date?: string | null
          state?: string | null
          state_registration?: string | null
          status?: Database["public"]["Enums"]["client_status"]
          trade_name?: string | null
          traffic_manager_id?: string | null
          updated_at?: string
          user_id?: string | null
          whatsapp?: string | null
          zip_code?: string | null
        }
        Update: {
          instagram_handle?: string | null
          onboarding_open?: boolean
          planned_hours_month?: number | null
          format_quotas?: Json
          churned?: boolean
          is_internal?: boolean
          churn_date?: string | null
          churn_reason?: string | null
          churn_notes?: string | null
          account_manager_id?: string | null
          address?: string | null
          city?: string | null
          calendar_label_color?: string | null
          cnpj?: string | null
          company_size?: string | null
          created_at?: string
          created_by?: string | null
          editorial_deadline?: string | null
          email?: string | null
          id?: string
          journey_stage?: Database["public"]["Enums"]["client_journey_stage"]
          journey_updated_at?: string
          legal_name?: string | null
          logo_url?: string | null
          monthly_post_quota?: number | null
          name?: string
          notes?: string | null
          phone?: string | null
          plan?: string | null
          profile_project_deadline?: string | null
          responsible?: string | null
          responsible_role?: string | null
          segment?: string | null
          social_manager_id?: string | null
          start_date?: string | null
          state?: string | null
          state_registration?: string | null
          status?: Database["public"]["Enums"]["client_status"]
          trade_name?: string | null
          traffic_manager_id?: string | null
          updated_at?: string
          user_id?: string | null
          whatsapp?: string | null
          zip_code?: string | null
        }
        Relationships: []
      }
      commemorative_dates: {
        Row: {
          category: string | null
          created_at: string
          created_by: string | null
          day: number
          emoji: string | null
          id: string
          is_national: boolean
          month: number
          name: string
          notes: string | null
          updated_at: string
        }
        Insert: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          day: number
          emoji?: string | null
          id?: string
          is_national?: boolean
          month: number
          name: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          day?: number
          emoji?: string | null
          id?: string
          is_national?: boolean
          month?: number
          name?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      course_lessons: {
        Row: {
          content_type: string
          course_id: string
          created_at: string
          description: string | null
          duration_minutes: number | null
          file_url: string | null
          id: string
          is_free_preview: boolean
          module_id: string
          sort_order: number
          text_content: string | null
          title: string
          updated_at: string
          video_url: string | null
        }
        Insert: {
          content_type?: string
          course_id: string
          created_at?: string
          description?: string | null
          duration_minutes?: number | null
          file_url?: string | null
          id?: string
          is_free_preview?: boolean
          module_id: string
          sort_order?: number
          text_content?: string | null
          title: string
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          content_type?: string
          course_id?: string
          created_at?: string
          description?: string | null
          duration_minutes?: number | null
          file_url?: string | null
          id?: string
          is_free_preview?: boolean
          module_id?: string
          sort_order?: number
          text_content?: string | null
          title?: string
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "course_lessons_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_lessons_module_id_fkey"
            columns: ["module_id"]
            isOneToOne: false
            referencedRelation: "course_modules"
            referencedColumns: ["id"]
          },
        ]
      }
      course_modules: {
        Row: {
          course_id: string
          created_at: string
          description: string | null
          id: string
          sort_order: number
          title: string
          updated_at: string
        }
        Insert: {
          course_id: string
          created_at?: string
          description?: string | null
          id?: string
          sort_order?: number
          title: string
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          description?: string | null
          id?: string
          sort_order?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_modules_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_purchases: {
        Row: {
          amount_cents: number
          course_id: string
          created_at: string
          currency: string
          external_id: string | null
          id: string
          note: string | null
          paid_at: string | null
          provider: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_cents?: number
          course_id: string
          created_at?: string
          currency?: string
          external_id?: string | null
          id?: string
          note?: string | null
          paid_at?: string | null
          provider?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          course_id?: string
          created_at?: string
          currency?: string
          external_id?: string | null
          id?: string
          note?: string | null
          paid_at?: string | null
          provider?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_purchases_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          category: string | null
          created_at: string
          created_by: string | null
          currency: string
          description: string | null
          duration_minutes: number | null
          id: string
          is_published: boolean
          level: string | null
          price_cents: number
          short_description: string | null
          slug: string
          sort_order: number
          thumbnail_url: string | null
          title: string
          updated_at: string
        }
        Insert: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string | null
          duration_minutes?: number | null
          id?: string
          is_published?: boolean
          level?: string | null
          price_cents?: number
          short_description?: string | null
          slug: string
          sort_order?: number
          thumbnail_url?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string | null
          duration_minutes?: number | null
          id?: string
          is_published?: boolean
          level?: string | null
          price_cents?: number
          short_description?: string | null
          slug?: string
          sort_order?: number
          thumbnail_url?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      file_folders: {
        Row: {
          client_id: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          parent_id: string | null
          updated_at: string
        }
        Insert: {
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          parent_id?: string | null
          updated_at?: string
        }
        Update: {
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          parent_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "file_folders_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "file_folders_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "file_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      files: {
        Row: {
          is_shared: boolean

          category: Database["public"]["Enums"]["file_category"]
          client_id: string | null
          created_at: string
          description: string | null
          folder_id: string | null
          id: string
          mime_type: string | null
          name: string
          size_bytes: number
          storage_path: string
          tags: string[]
          updated_at: string
          uploaded_by: string | null
        }
        Insert: {
          is_shared?: boolean

          category?: Database["public"]["Enums"]["file_category"]
          client_id?: string | null
          created_at?: string
          description?: string | null
          folder_id?: string | null
          id?: string
          mime_type?: string | null
          name: string
          size_bytes?: number
          storage_path: string
          tags?: string[]
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          is_shared?: boolean

          category?: Database["public"]["Enums"]["file_category"]
          client_id?: string | null
          created_at?: string
          description?: string | null
          folder_id?: string | null
          id?: string
          mime_type?: string | null
          name?: string
          size_bytes?: number
          storage_path?: string
          tags?: string[]
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "files_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "file_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_settings: {
        Row: {
          id: number
          pix_key: string
          pix_key_type: string
          merchant_name: string
          merchant_city: string
          lead_days: number
          reminders_enabled: boolean
          reminder_before: string
          reminder_due: string
          reminder_after: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: number
          pix_key?: string
          pix_key_type?: string
          merchant_name?: string
          merchant_city?: string
          lead_days?: number
          reminders_enabled?: boolean
          reminder_before: string
          reminder_due: string
          reminder_after: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: number
          pix_key?: string
          pix_key_type?: string
          merchant_name?: string
          merchant_city?: string
          lead_days?: number
          reminders_enabled?: boolean
          reminder_before?: string
          reminder_due?: string
          reminder_after?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      finance_charge_reminders: {
        Row: {
          id: string
          charge_id: string
          kind: string
          channel: string
          recipient: string | null
          sent_at: string
          sent_by: string | null
        }
        Insert: {
          id?: string
          charge_id: string
          kind: string
          channel: string
          recipient?: string | null
          sent_at?: string
          sent_by?: string | null
        }
        Update: {
          id?: string
          charge_id?: string
          kind?: string
          channel?: string
          recipient?: string | null
          sent_at?: string
          sent_by?: string | null
        }
        Relationships: []
      }
      finance_plans: {
        Row: {
          hours_per_month: number | null
          key: string
          name: string
          amount: number
          months: number
          posts: number | null
          videos: number | null
          networks: string[]
          includes: string
          active: boolean
          sort_order: number
          updated_at: string
        }
        Insert: {
          hours_per_month?: number | null
          key: string
          name: string
          amount: number
          months?: number
          posts?: number | null
          videos?: number | null
          networks?: string[]
          includes?: string
          active?: boolean
          sort_order?: number
          updated_at?: string
        }
        Update: {
          hours_per_month?: number | null
          key?: string
          name?: string
          amount?: number
          months?: number
          posts?: number | null
          videos?: number | null
          networks?: string[]
          includes?: string
          active?: boolean
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      team_costs: {
        Row: {
          id: string
          user_id: string | null
          name: string
          kind: string
          cost_mode: string
          hourly_rate: number | null
          monthly_amount: number | null
          monthly_hours: number | null
          delivery_rate: number | null
          active: boolean
          notes: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id?: string | null
          name: string
          kind?: string
          cost_mode?: string
          hourly_rate?: number | null
          monthly_amount?: number | null
          monthly_hours?: number | null
          delivery_rate?: number | null
          active?: boolean
          notes?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string | null
          name?: string
          kind?: string
          cost_mode?: string
          hourly_rate?: number | null
          monthly_amount?: number | null
          monthly_hours?: number | null
          delivery_rate?: number | null
          active?: boolean
          notes?: string
          updated_at?: string
        }
        Relationships: []
      }
      time_entries: {
        Row: {
          id: string
          user_id: string
          client_id: string | null
          activity: string
          entry_date: string
          minutes: number
          task_id: string | null
          post_id: string | null
          source: string
          note: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          client_id?: string | null
          activity: string
          entry_date?: string
          minutes: number
          task_id?: string | null
          post_id?: string | null
          source?: string
          note?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          client_id?: string | null
          activity?: string
          entry_date?: string
          minutes?: number
          task_id?: string | null
          post_id?: string | null
          source?: string
          note?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      time_timers: {
        Row: {
          user_id: string
          started_at: string
          client_id: string | null
          activity: string
          task_id: string | null
          post_id: string | null
          label: string
        }
        Insert: {
          user_id?: string
          started_at?: string
          client_id?: string | null
          activity: string
          task_id?: string | null
          post_id?: string | null
          label?: string
        }
        Update: {
          user_id?: string
          started_at?: string
          client_id?: string | null
          activity?: string
          task_id?: string | null
          post_id?: string | null
          label?: string
        }
        Relationships: []
      }
      time_prefs: {
        Row: {
          user_id: string
          reminder_enabled: boolean
          updated_at: string
        }
        Insert: {
          user_id?: string
          reminder_enabled?: boolean
          updated_at?: string
        }
        Update: {
          user_id?: string
          reminder_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      client_hour_alerts: {
        Row: {
          client_id: string
          month: string
          level: number
          used_hours: number
          planned_hours: number
          created_at: string
        }
        Insert: {
          client_id: string
          month: string
          level: number
          used_hours: number
          planned_hours: number
          created_at?: string
        }
        Update: {
          client_id?: string
          month?: string
          level?: number
          used_hours?: number
          planned_hours?: number
          created_at?: string
        }
        Relationships: []
      }
      client_costs: {
        Row: {
          id: string
          client_id: string
          month: string
          category: string
          description: string
          freelancer_id: string | null
          quantity: number | null
          amount: number
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          client_id: string
          month: string
          category?: string
          description: string
          freelancer_id?: string | null
          quantity?: number | null
          amount: number
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          client_id?: string
          month?: string
          category?: string
          description?: string
          freelancer_id?: string | null
          quantity?: number | null
          amount?: number
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      agency_fixed_costs: {
        Row: {
          id: string
          description: string
          amount: number
          start_month: string
          end_month: string | null
          created_at: string
        }
        Insert: {
          id?: string
          description: string
          amount: number
          start_month: string
          end_month?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          description?: string
          amount?: number
          start_month?: string
          end_month?: string | null
          created_at?: string
        }
        Relationships: []
      }
      profit_settings: {
        Row: {
          id: number
          margin_alert_pct: number
          updated_at: string
        }
        Insert: {
          id?: number
          margin_alert_pct?: number
          updated_at?: string
        }
        Update: {
          id?: number
          margin_alert_pct?: number
          updated_at?: string
        }
        Relationships: []
      }
      client_contacts: {
        Row: {
          id: string
          client_id: string
          role: string
          name: string
          whatsapp: string | null
          email: string | null
          notes: string
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          client_id: string
          role: string
          name: string
          whatsapp?: string | null
          email?: string | null
          notes?: string
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          client_id?: string
          role?: string
          name?: string
          whatsapp?: string | null
          email?: string | null
          notes?: string
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      client_next_steps: {
        Row: {
          client_id: string
          next_step: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          client_id: string
          next_step: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          client_id?: string
          next_step?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      client_onboarding_checklist: {
        Row: {
          client_id: string
          items: Json
          welcome_sent_at: string | null
          completed_at: string | null
          updated_at: string
        }
        Insert: {
          client_id: string
          items?: Json
          welcome_sent_at?: string | null
          completed_at?: string | null
          updated_at?: string
        }
        Update: {
          client_id?: string
          items?: Json
          welcome_sent_at?: string | null
          completed_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      client_exits: {
        Row: {
          id: string
          client_id: string
          requested_on: string
          end_date: string
          reason: string
          reason_text: string
          try_revert: boolean
          status: string
          checklist: Json
          farewell_sent_at: string | null
          closed_at: string | null
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          client_id: string
          requested_on: string
          end_date: string
          reason: string
          reason_text?: string
          try_revert?: boolean
          status?: string
          checklist?: Json
          farewell_sent_at?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          client_id?: string
          requested_on?: string
          end_date?: string
          reason?: string
          reason_text?: string
          try_revert?: boolean
          status?: string
          checklist?: Json
          farewell_sent_at?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      client_lifecycle_settings: {
        Row: {
          id: number
          welcome_message: string
          farewell_message: string
          notice_days: number
          updated_at: string
        }
        Insert: {
          id?: number
          welcome_message: string
          farewell_message: string
          notice_days?: number
          updated_at?: string
        }
        Update: {
          id?: number
          welcome_message?: string
          farewell_message?: string
          notice_days?: number
          updated_at?: string
        }
        Relationships: []
      }
      client_freezes: {
        Row: {
          id: string
          client_id: string
          reason: string
          reason_text: string
          review_date: string
          deliveries: string
          status: string
          started_on: string
          ended_on: string | null
          outcome_note: string
          review_notified_for: string | null
          created_at: string
          created_by: string | null
          ended_by: string | null
        }
        Insert: {
          id?: string
          client_id: string
          reason: string
          reason_text?: string
          review_date: string
          deliveries: string
          status?: string
          started_on?: string
          ended_on?: string | null
          outcome_note?: string
          review_notified_for?: string | null
          created_at?: string
          created_by?: string | null
          ended_by?: string | null
        }
        Update: {
          id?: string
          client_id?: string
          reason?: string
          reason_text?: string
          review_date?: string
          deliveries?: string
          status?: string
          started_on?: string
          ended_on?: string | null
          outcome_note?: string
          review_notified_for?: string | null
          created_at?: string
          created_by?: string | null
          ended_by?: string | null
        }
        Relationships: []
      }
      client_freeze_events: {
        Row: {
          id: string
          client_id: string
          freeze_id: string | null
          kind: string
          happened_on: string
          text: string
          amount: number | null
          created_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          client_id: string
          freeze_id?: string | null
          kind: string
          happened_on?: string
          text?: string
          amount?: number | null
          created_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          client_id?: string
          freeze_id?: string | null
          kind?: string
          happened_on?: string
          text?: string
          amount?: number | null
          created_at?: string
          created_by?: string | null
        }
        Relationships: []
      }
      client_freeze_posts: {
        Row: {
          freeze_id: string
          post_id: string
          prev_status: string
        }
        Insert: {
          freeze_id: string
          post_id: string
          prev_status: string
        }
        Update: {
          freeze_id?: string
          post_id?: string
          prev_status?: string
        }
        Relationships: []
      }
      client_freeze_months: {
        Row: {
          freeze_id: string
          year: number
          month: number
          adjustment: number
        }
        Insert: {
          freeze_id: string
          year: number
          month: number
          adjustment: number
        }
        Update: {
          freeze_id?: string
          year?: number
          month?: number
          adjustment?: number
        }
        Relationships: []
      }
      finance_charges: {
        Row: {
          pre_negotiation_status: string | null
          billing_stage: string
          pay_token: string
          pix_txid: string | null
          reported_at: string | null
          reported_amount: number | null
          receipt_path: string | null
          report_note: string | null
          gateway: string
          gateway_id: string | null
          gateway_url: string | null
          competence: string | null
          payment_url: string | null

          amount: number
          amount_received: number | null
          client_id: string
          contract_id: string | null
          created_at: string
          created_by: string | null
          description: string
          due_date: string
          id: string
          notes: string | null
          paid_date: string | null
          payment_method_id: string | null
          responsible_id: string | null
          service_key: string | null
          service_label: string | null
          status: Database["public"]["Enums"]["finance_status"]
          updated_at: string
        }
        Insert: {
          pre_negotiation_status?: string | null
          billing_stage?: string
          pay_token?: string
          pix_txid?: string | null
          reported_at?: string | null
          reported_amount?: number | null
          receipt_path?: string | null
          report_note?: string | null
          gateway?: string
          gateway_id?: string | null
          gateway_url?: string | null
          competence?: string | null
          payment_url?: string | null

          amount?: number
          amount_received?: number | null
          client_id: string
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          description: string
          due_date: string
          id?: string
          notes?: string | null
          paid_date?: string | null
          payment_method_id?: string | null
          responsible_id?: string | null
          service_key?: string | null
          service_label?: string | null
          status?: Database["public"]["Enums"]["finance_status"]
          updated_at?: string
        }
        Update: {
          pre_negotiation_status?: string | null
          billing_stage?: string
          pay_token?: string
          pix_txid?: string | null
          reported_at?: string | null
          reported_amount?: number | null
          receipt_path?: string | null
          report_note?: string | null
          gateway?: string
          gateway_id?: string | null
          gateway_url?: string | null
          competence?: string | null
          payment_url?: string | null

          amount?: number
          amount_received?: number | null
          client_id?: string
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string
          id?: string
          notes?: string | null
          paid_date?: string | null
          payment_method_id?: string | null
          responsible_id?: string | null
          service_key?: string | null
          service_label?: string | null
          status?: Database["public"]["Enums"]["finance_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_charges_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_charges_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "finance_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_charges_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "finance_payment_methods"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_contracts: {
        Row: {
          plan_key: string | null
          duration_months: number
          auto_renew: boolean
          payment_method_id: string | null
          reminders_enabled: boolean
          renewal_alerted_for: string | null
          amount: number
          auto_billing: boolean
          billing_paused_at: string | null
          client_id: string
          contract_number: string | null
          created_at: string
          created_by: string | null
          due_day: number | null
          end_date: string | null
          file_name: string | null
          id: string
          last_billed_on: string | null
          notes: string | null
          periodicity: Database["public"]["Enums"]["finance_periodicity"]
          service_key: string | null
          service_label: string | null
          start_date: string | null
          status: Database["public"]["Enums"]["finance_contract_status"]
          storage_path: string | null
          updated_at: string
        }
        Insert: {
          plan_key?: string | null
          duration_months?: number
          auto_renew?: boolean
          payment_method_id?: string | null
          reminders_enabled?: boolean
          renewal_alerted_for?: string | null
          amount?: number
          auto_billing?: boolean
          billing_paused_at?: string | null
          client_id: string
          contract_number?: string | null
          created_at?: string
          created_by?: string | null
          due_day?: number | null
          end_date?: string | null
          file_name?: string | null
          id?: string
          last_billed_on?: string | null
          notes?: string | null
          periodicity?: Database["public"]["Enums"]["finance_periodicity"]
          service_key?: string | null
          service_label?: string | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["finance_contract_status"]
          storage_path?: string | null
          updated_at?: string
        }
        Update: {
          plan_key?: string | null
          duration_months?: number
          auto_renew?: boolean
          payment_method_id?: string | null
          reminders_enabled?: boolean
          renewal_alerted_for?: string | null
          amount?: number
          auto_billing?: boolean
          billing_paused_at?: string | null
          client_id?: string
          contract_number?: string | null
          created_at?: string
          created_by?: string | null
          due_day?: number | null
          end_date?: string | null
          file_name?: string | null
          id?: string
          last_billed_on?: string | null
          notes?: string | null
          periodicity?: Database["public"]["Enums"]["finance_periodicity"]
          service_key?: string | null
          service_label?: string | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["finance_contract_status"]
          storage_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_contracts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_expense_categories: {
        Row: {
          created_at: string
          created_by: string | null
          group_key: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          group_key?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          group_key?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      finance_history: {
        Row: {
          actor_id: string | null
          amount: number | null
          charge_id: string | null
          client_id: string | null
          contract_id: string | null
          created_at: string
          detail: string | null
          event_type: string
          id: string
          payable_id: string | null
          supplier_id: string | null
          title: string
        }
        Insert: {
          actor_id?: string | null
          amount?: number | null
          charge_id?: string | null
          client_id?: string | null
          contract_id?: string | null
          created_at?: string
          detail?: string | null
          event_type: string
          id?: string
          payable_id?: string | null
          supplier_id?: string | null
          title: string
        }
        Update: {
          actor_id?: string | null
          amount?: number | null
          charge_id?: string | null
          client_id?: string | null
          contract_id?: string | null
          created_at?: string
          detail?: string | null
          event_type?: string
          id?: string
          payable_id?: string | null
          supplier_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_history_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "finance_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_history_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_history_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "finance_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_history_payable_id_fkey"
            columns: ["payable_id"]
            isOneToOne: false
            referencedRelation: "finance_payables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_history_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "finance_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_payable_attachments: {
        Row: {
          created_at: string
          file_name: string
          id: string
          kind: string
          mime_type: string | null
          payable_id: string
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          kind?: string
          mime_type?: string | null
          payable_id: string
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          kind?: string
          mime_type?: string | null
          payable_id?: string
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_payable_attachments_payable_id_fkey"
            columns: ["payable_id"]
            isOneToOne: false
            referencedRelation: "finance_payables"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_payables: {
        Row: {
          amount: number
          amount_paid: number | null
          category_id: string | null
          competence: string | null
          cost_center: string | null
          created_at: string
          created_by: string | null
          description: string
          due_date: string
          id: string
          notes: string | null
          paid_date: string | null
          payment_method_id: string | null
          recurring_id: string | null
          responsible_id: string | null
          status: Database["public"]["Enums"]["finance_status"]
          supplier_id: string | null
          updated_at: string
        }
        Insert: {
          amount?: number
          amount_paid?: number | null
          category_id?: string | null
          competence?: string | null
          cost_center?: string | null
          created_at?: string
          created_by?: string | null
          description: string
          due_date: string
          id?: string
          notes?: string | null
          paid_date?: string | null
          payment_method_id?: string | null
          recurring_id?: string | null
          responsible_id?: string | null
          status?: Database["public"]["Enums"]["finance_status"]
          supplier_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          amount_paid?: number | null
          category_id?: string | null
          competence?: string | null
          cost_center?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string
          id?: string
          notes?: string | null
          paid_date?: string | null
          payment_method_id?: string | null
          recurring_id?: string | null
          responsible_id?: string | null
          status?: Database["public"]["Enums"]["finance_status"]
          supplier_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_payables_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "finance_expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_payables_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "finance_payment_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_payables_recurring_id_fkey"
            columns: ["recurring_id"]
            isOneToOne: false
            referencedRelation: "finance_recurring_expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_payables_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "finance_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_payment_methods: {
        Row: {
          created_at: string
          gateway: string | null
          id: string
          is_active: boolean
          is_default: boolean
          key: string
          label: string
          notes: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          gateway?: string | null
          id?: string
          is_active?: boolean
          is_default?: boolean
          key: string
          label: string
          notes?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          gateway?: string | null
          id?: string
          is_active?: boolean
          is_default?: boolean
          key?: string
          label?: string
          notes?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      finance_recurring_expenses: {
        Row: {
          amount: number
          category_id: string | null
          cost_center: string | null
          created_at: string
          created_by: string | null
          description: string
          due_day: number
          end_date: string | null
          id: string
          notes: string | null
          payment_method_id: string | null
          periodicity: Database["public"]["Enums"]["finance_periodicity"]
          start_date: string
          status: string
          supplier_id: string | null
          updated_at: string
        }
        Insert: {
          amount?: number
          category_id?: string | null
          cost_center?: string | null
          created_at?: string
          created_by?: string | null
          description: string
          due_day?: number
          end_date?: string | null
          id?: string
          notes?: string | null
          payment_method_id?: string | null
          periodicity?: Database["public"]["Enums"]["finance_periodicity"]
          start_date?: string
          status?: string
          supplier_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          category_id?: string | null
          cost_center?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          due_day?: number
          end_date?: string | null
          id?: string
          notes?: string | null
          payment_method_id?: string | null
          periodicity?: Database["public"]["Enums"]["finance_periodicity"]
          start_date?: string
          status?: string
          supplier_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_recurring_expenses_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "finance_expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_recurring_expenses_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "finance_payment_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_recurring_expenses_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "finance_suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_suppliers: {
        Row: {
          category_id: string | null
          cost_center: string | null
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          is_active: boolean
          legal_name: string | null
          name: string
          notes: string | null
          phone: string | null
          tax_id: string | null
          updated_at: string
          whatsapp: string | null
        }
        Insert: {
          category_id?: string | null
          cost_center?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          is_active?: boolean
          legal_name?: string | null
          name: string
          notes?: string | null
          phone?: string | null
          tax_id?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          category_id?: string | null
          cost_center?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          is_active?: boolean
          legal_name?: string | null
          name?: string
          notes?: string | null
          phone?: string | null
          tax_id?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_suppliers_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "finance_expense_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_transactions: {
        Row: {
          amount: number
          category: string | null
          client_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          description: string
          due_date: string | null
          id: string
          issue_date: string
          notes: string | null
          paid_date: string | null
          payment_method: string | null
          recurrence: string | null
          recurrence_active: boolean
          recurrence_parent_id: string | null
          status: Database["public"]["Enums"]["finance_status"]
          type: Database["public"]["Enums"]["finance_type"]
          updated_at: string
        }
        Insert: {
          amount?: number
          category?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          description: string
          due_date?: string | null
          id?: string
          issue_date?: string
          notes?: string | null
          paid_date?: string | null
          payment_method?: string | null
          recurrence?: string | null
          recurrence_active?: boolean
          recurrence_parent_id?: string | null
          status?: Database["public"]["Enums"]["finance_status"]
          type?: Database["public"]["Enums"]["finance_type"]
          updated_at?: string
        }
        Update: {
          amount?: number
          category?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          description?: string
          due_date?: string | null
          id?: string
          issue_date?: string
          notes?: string | null
          paid_date?: string | null
          payment_method?: string | null
          recurrence?: string | null
          recurrence_active?: boolean
          recurrence_parent_id?: string | null
          status?: Database["public"]["Enums"]["finance_status"]
          type?: Database["public"]["Enums"]["finance_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_transactions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_transactions_recurrence_parent_id_fkey"
            columns: ["recurrence_parent_id"]
            isOneToOne: false
            referencedRelation: "finance_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      landing_pages: {
        Row: {
          builder: string | null
          client_id: string
          created_at: string
          created_by: string | null
          domain: string | null
          edit_url: string | null
          id: string
          name: string
          notes: string | null
          owner_id: string | null
          production_url: string | null
          published_at: string | null
          staging_url: string | null
          status: Database["public"]["Enums"]["landing_page_status"]
          updated_at: string
          visible_to_client: boolean
        }
        Insert: {
          builder?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          domain?: string | null
          edit_url?: string | null
          id?: string
          name: string
          notes?: string | null
          owner_id?: string | null
          production_url?: string | null
          published_at?: string | null
          staging_url?: string | null
          status?: Database["public"]["Enums"]["landing_page_status"]
          updated_at?: string
          visible_to_client?: boolean
        }
        Update: {
          builder?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          domain?: string | null
          edit_url?: string | null
          id?: string
          name?: string
          notes?: string | null
          owner_id?: string | null
          production_url?: string | null
          published_at?: string | null
          staging_url?: string | null
          status?: Database["public"]["Enums"]["landing_page_status"]
          updated_at?: string
          visible_to_client?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "landing_pages_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      meetings: {
        Row: {
          client_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          duration_minutes: number
          id: string
          location: string | null
          meeting_date: string
          meeting_time: string | null
          meeting_url: string | null
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          duration_minutes?: number
          id?: string
          location?: string | null
          meeting_date: string
          meeting_time?: string | null
          meeting_url?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          duration_minutes?: number
          id?: string
          location?: string | null
          meeting_date?: string
          meeting_time?: string | null
          meeting_url?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meetings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      module_visibility: {
        Row: {
          created_at: string
          id: string
          module_key: string
          scope: string
          scope_id: string
          updated_at: string
          updated_by: string | null
          visible: boolean
        }
        Insert: {
          created_at?: string
          id?: string
          module_key: string
          scope: string
          scope_id: string
          updated_at?: string
          updated_by?: string | null
          visible?: boolean
        }
        Update: {
          created_at?: string
          id?: string
          module_key?: string
          scope?: string
          scope_id?: string
          updated_at?: string
          updated_by?: string | null
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "module_visibility_module_key_fkey"
            columns: ["module_key"]
            isOneToOne: false
            referencedRelation: "app_modules"
            referencedColumns: ["key"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          created_at: string
          notify_approvals: boolean
          notify_comments: boolean
          notify_files: boolean
          notify_publish: boolean
          notify_tasks: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          notify_approvals?: boolean
          notify_comments?: boolean
          notify_files?: boolean
          notify_publish?: boolean
          notify_tasks?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          notify_approvals?: boolean
          notify_comments?: boolean
          notify_files?: boolean
          notify_publish?: boolean
          notify_tasks?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          link: string | null
          read: boolean
          title: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          read?: boolean
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          read?: boolean
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      post_activity_log: {
        Row: {
          action: string
          actor_id: string | null
          client_id: string | null
          created_at: string
          detail: string | null
          id: string
          metadata: Json | null
          post_id: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          client_id?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          metadata?: Json | null
          post_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          client_id?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          metadata?: Json | null
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_activity_log_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_activity_log_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_approvals: {
        Row: {
          client_id: string
          created_at: string
          decided_by: string | null
          decision: Database["public"]["Enums"]["approval_decision"]
          feedback: string | null
          id: string
          post_id: string
          updated_at: string
        }
        Insert: {
          client_id: string
          created_at?: string
          decided_by?: string | null
          decision?: Database["public"]["Enums"]["approval_decision"]
          feedback?: string | null
          id?: string
          post_id: string
          updated_at?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          decided_by?: string | null
          decision?: Database["public"]["Enums"]["approval_decision"]
          feedback?: string | null
          id?: string
          post_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_approvals_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_approvals_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_comments: {
        Row: {
          author_id: string
          content: string
          created_at: string
          id: string
          is_internal: boolean
          parent_id: string | null
          post_id: string
          version_id?: string | null
        }
        Insert: {
          author_id: string
          content: string
          created_at?: string
          id?: string
          is_internal?: boolean
          parent_id?: string | null
          post_id: string
          version_id?: string | null
        }
        Update: {
          author_id?: string
          content?: string
          created_at?: string
          id?: string
          is_internal?: boolean
          parent_id?: string | null
          post_id?: string
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "post_comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "post_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_files: {
        Row: {
          sort_order: number;
          created_at: string
          file_name: string
          id: string
          mime_type: string | null
          post_id: string
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          mime_type?: string | null
          post_id: string
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          mime_type?: string | null
          post_id?: string
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "post_files_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_metrics: {
        Row: {
          clicks: number
          collected_at: string
          comments: number
          created_at: string
          created_by: string | null
          followers_gained: number
          id: string
          impressions: number
          likes: number
          network: string | null
          notes: string | null
          post_id: string
          profile_visits: number
          reach: number
          saves: number
          shares: number
          source: string
          views: number | null
          total_interactions: number | null
          follows: number | null
          updated_at: string
          video_views: number
        }
        Insert: {
          clicks?: number
          collected_at?: string
          comments?: number
          created_at?: string
          created_by?: string | null
          followers_gained?: number
          id?: string
          impressions?: number
          likes?: number
          network?: string | null
          notes?: string | null
          post_id: string
          profile_visits?: number
          reach?: number
          saves?: number
          shares?: number
          source?: string
          views?: number | null
          total_interactions?: number | null
          follows?: number | null
          updated_at?: string
          video_views?: number
        }
        Update: {
          clicks?: number
          collected_at?: string
          comments?: number
          created_at?: string
          created_by?: string | null
          followers_gained?: number
          id?: string
          impressions?: number
          likes?: number
          network?: string | null
          notes?: string | null
          post_id?: string
          profile_visits?: number
          reach?: number
          saves?: number
          shares?: number
          source?: string
          views?: number | null
          total_interactions?: number | null
          follows?: number | null
          updated_at?: string
          video_views?: number
        }
        Relationships: [
          {
            foreignKeyName: "post_metrics_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_versions: {
        Row: {
          change_note: string | null
          changed_by: string | null
          created_at: string
          id: string
          post_id: string
          snapshot: Json
          version_number: number
        }
        Insert: {
          change_note?: string | null
          changed_by?: string | null
          created_at?: string
          id?: string
          post_id: string
          snapshot: Json
          version_number: number
        }
        Update: {
          change_note?: string | null
          changed_by?: string | null
          created_at?: string
          id?: string
          post_id?: string
          snapshot?: Json
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "post_versions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          publication_confirmed_at: string | null
          publication_source: string | null
          extra_request_id: string | null
          in_recording: boolean
          instagram_media_id: string | null
          instagram_permalink: string | null
          content_revision: number
          caption: string | null
          client_id: string | null
          created_at: string
          created_by: string | null
          cta: string | null
          format: string | null
          hashtags: string | null
          headline: string | null
          id: string
          internal_notes: string | null
          objective: string | null
          pillar: string | null
          position: number
          recurrence: Json | null
          scheduled_date: string | null
          scheduled_time: string | null
          script: string | null
          slides: Json | null
          social_network: string | null
          social_networks: string[]
          status: Database["public"]["Enums"]["post_status"]
          subheadline: string | null
          theme: string | null
          title: string
          updated_at: string
        }
        Insert: {
          publication_confirmed_at?: string | null
          publication_source?: string | null
          extra_request_id?: string | null
          in_recording?: boolean
          instagram_media_id?: string | null
          instagram_permalink?: string | null
          content_revision?: number
          caption?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          cta?: string | null
          format?: string | null
          hashtags?: string | null
          headline?: string | null
          id?: string
          internal_notes?: string | null
          objective?: string | null
          pillar?: string | null
          position?: number
          recurrence?: Json | null
          scheduled_date?: string | null
          scheduled_time?: string | null
          script?: string | null
          slides?: Json | null
          social_network?: string | null
          social_networks?: string[]
          status?: Database["public"]["Enums"]["post_status"]
          subheadline?: string | null
          theme?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          publication_confirmed_at?: string | null
          publication_source?: string | null
          extra_request_id?: string | null
          in_recording?: boolean
          instagram_media_id?: string | null
          instagram_permalink?: string | null
          content_revision?: number
          caption?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          cta?: string | null
          format?: string | null
          hashtags?: string | null
          headline?: string | null
          id?: string
          internal_notes?: string | null
          objective?: string | null
          pillar?: string | null
          position?: number
          recurrence?: Json | null
          scheduled_date?: string | null
          scheduled_time?: string | null
          script?: string | null
          slides?: Json | null
          social_network?: string | null
          social_networks?: string[]
          status?: Database["public"]["Enums"]["post_status"]
          subheadline?: string | null
          theme?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "posts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          cargo: string | null
          company: string | null
          created_at: string
          email: string | null
          id: string
          name: string | null
          phone: string | null
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          cargo?: string | null
          company?: string | null
          created_at?: string
          email?: string | null
          id: string
          name?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          cargo?: string | null
          company?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      task_checklist: {
        Row: {
          content: string
          created_at: string
          done: boolean
          id: string
          position: number
          task_id: string
        }
        Insert: {
          content: string
          created_at?: string
          done?: boolean
          id?: string
          position?: number
          task_id: string
        }
        Update: {
          content?: string
          created_at?: string
          done?: boolean
          id?: string
          position?: number
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_checklist_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comments: {
        Row: {
          author_id: string
          content: string
          created_at: string
          id: string
          task_id: string
        }
        Insert: {
          author_id: string
          content: string
          created_at?: string
          id?: string
          task_id: string
        }
        Update: {
          author_id?: string
          content?: string
          created_at?: string
          id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_comments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_files: {
        Row: {
          created_at: string
          id: string
          mime_type: string | null
          name: string
          size_bytes: number | null
          storage_path: string
          task_id: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          mime_type?: string | null
          name: string
          size_bytes?: number | null
          storage_path: string
          task_id: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          mime_type?: string | null
          name?: string
          size_bytes?: number | null
          storage_path?: string
          task_id?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_files_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assignee_id: string | null
          client_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          id: string
          position: number
          priority: Database["public"]["Enums"]["task_priority"]
          recurrence: Json | null
          source_post_id: string | null
          status: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at: string
        }
        Insert: {
          assignee_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          position?: number
          priority?: Database["public"]["Enums"]["task_priority"]
          recurrence?: Json | null
          source_post_id?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          position?: number
          priority?: Database["public"]["Enums"]["task_priority"]
          recurrence?: Json | null
          source_post_id?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_source_post_id_fkey"
            columns: ["source_post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      traffic_campaigns: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          daily_budget: number | null
          end_date: string | null
          external_id: string | null
          id: string
          landing_page_id: string | null
          name: string
          notes: string | null
          objective: Database["public"]["Enums"]["traffic_objective"]
          owner_id: string | null
          platform: Database["public"]["Enums"]["traffic_platform"]
          start_date: string | null
          status: Database["public"]["Enums"]["traffic_campaign_status"]
          total_budget: number | null
          updated_at: string
        }
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          daily_budget?: number | null
          end_date?: string | null
          external_id?: string | null
          id?: string
          landing_page_id?: string | null
          name: string
          notes?: string | null
          objective?: Database["public"]["Enums"]["traffic_objective"]
          owner_id?: string | null
          platform?: Database["public"]["Enums"]["traffic_platform"]
          start_date?: string | null
          status?: Database["public"]["Enums"]["traffic_campaign_status"]
          total_budget?: number | null
          updated_at?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          daily_budget?: number | null
          end_date?: string | null
          external_id?: string | null
          id?: string
          landing_page_id?: string | null
          name?: string
          notes?: string | null
          objective?: Database["public"]["Enums"]["traffic_objective"]
          owner_id?: string | null
          platform?: Database["public"]["Enums"]["traffic_platform"]
          start_date?: string | null
          status?: Database["public"]["Enums"]["traffic_campaign_status"]
          total_budget?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "traffic_campaigns_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "traffic_campaigns_landing_page_id_fkey"
            columns: ["landing_page_id"]
            isOneToOne: false
            referencedRelation: "landing_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      traffic_leads: {
        Row: {
          campaign_id: string | null
          client_id: string
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          name: string
          notes: string | null
          owner_id: string | null
          phone: string | null
          platform: Database["public"]["Enums"]["traffic_platform"] | null
          position: number
          source: string | null
          stage: Database["public"]["Enums"]["traffic_lead_stage"]
          updated_at: string
          value: number | null
        }
        Insert: {
          campaign_id?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          owner_id?: string | null
          phone?: string | null
          platform?: Database["public"]["Enums"]["traffic_platform"] | null
          position?: number
          source?: string | null
          stage?: Database["public"]["Enums"]["traffic_lead_stage"]
          updated_at?: string
          value?: number | null
        }
        Update: {
          campaign_id?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          owner_id?: string | null
          phone?: string | null
          platform?: Database["public"]["Enums"]["traffic_platform"] | null
          position?: number
          source?: string | null
          stage?: Database["public"]["Enums"]["traffic_lead_stage"]
          updated_at?: string
          value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "traffic_leads_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "traffic_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "traffic_leads_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      traffic_metrics: {
        Row: {
          campaign_id: string
          clicks: number
          collected_at: string
          conversions: number
          created_at: string
          created_by: string | null
          id: string
          impressions: number
          leads: number
          notes: string | null
          reach: number
          revenue: number | null
          roas: number | null
          spend: number
          updated_at: string
        }
        Insert: {
          campaign_id: string
          clicks?: number
          collected_at?: string
          conversions?: number
          created_at?: string
          created_by?: string | null
          id?: string
          impressions?: number
          leads?: number
          notes?: string | null
          reach?: number
          revenue?: number | null
          roas?: number | null
          spend?: number
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          clicks?: number
          collected_at?: string
          conversions?: number
          created_at?: string
          created_by?: string | null
          id?: string
          impressions?: number
          leads?: number
          notes?: string | null
          reach?: number
          revenue?: number | null
          roas?: number | null
          spend?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "traffic_metrics_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "traffic_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      user_app_roles: {
        Row: {
          assigned_by: string | null
          created_at: string
          id: string
          role_key: string
          user_id: string
        }
        Insert: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          role_key: string
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          created_at?: string
          id?: string
          role_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_app_roles_role_key_fkey"
            columns: ["role_key"]
            isOneToOne: false
            referencedRelation: "app_roles"
            referencedColumns: ["key"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vault_attachments: {
        Row: {
          created_at: string
          credential_id: string
          file_name: string
          id: string
          label: string | null
          mime_type: string | null
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          credential_id: string
          file_name: string
          id?: string
          label?: string | null
          mime_type?: string | null
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          credential_id?: string
          file_name?: string
          id?: string
          label?: string | null
          mime_type?: string | null
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vault_attachments_credential_id_fkey"
            columns: ["credential_id"]
            isOneToOne: false
            referencedRelation: "vault_credentials"
            referencedColumns: ["id"]
          },
        ]
      }
      vault_credential_history: {
        Row: {
          action: string
          changed_by: string | null
          created_at: string
          credential_id: string
          field: string | null
          id: string
          new_value: string | null
          old_value: string | null
        }
        Insert: {
          action: string
          changed_by?: string | null
          created_at?: string
          credential_id: string
          field?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
        }
        Update: {
          action?: string
          changed_by?: string | null
          created_at?: string
          credential_id?: string
          field?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vault_credential_history_credential_id_fkey"
            columns: ["credential_id"]
            isOneToOne: false
            referencedRelation: "vault_credentials"
            referencedColumns: ["id"]
          },
        ]
      }
      vault_credentials: {
        Row: {
          backup_codes_encrypted: string | null
          client_id: string | null
          created_at: string
          created_by: string | null
          has_2fa: boolean
          id: string
          notes: string | null
          password_encrypted: string
          platform: string
          updated_at: string
          url: string | null
          username: string
        }
        Insert: {
          backup_codes_encrypted?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          has_2fa?: boolean
          id?: string
          notes?: string | null
          password_encrypted: string
          platform: string
          updated_at?: string
          url?: string | null
          username: string
        }
        Update: {
          backup_codes_encrypted?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          has_2fa?: boolean
          id?: string
          notes?: string | null
          password_encrypted?: string
          platform?: string
          updated_at?: string
          url?: string | null
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "vault_credentials_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_settings: {
        Row: {
          created_at: string
          id: number
          logo_url: string | null
          name: string
          primary_color: string | null
          timezone: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          id?: number
          logo_url?: string | null
          name?: string
          primary_color?: string | null
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          id?: number
          logo_url?: string | null
          name?: string
          primary_color?: string | null
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      portal_posts: { Row: Database["public"]["Tables"]["posts"]["Row"]; Relationships: [] };
      retention_overview: { Row: RetentionAccount; Relationships: [] }
    }
    Functions: {
      public_brand: { Args: never; Returns: Json }
      can_create_calendar: { Args: Record<PropertyKey, never>; Returns: boolean };
      can_edit_calendar: { Args: Record<PropertyKey, never>; Returns: boolean };
      calendar_timezone: { Args: Record<PropertyKey, never>; Returns: string };
      save_calendar_post: { Args: { _post_id: string; _expected_updated_at: string; _patch: Json }; Returns: Json };
      change_calendar_media: { Args: { _post_id: string; _expected_updated_at: string; _action: string; _file: Json }; Returns: Json };

      save_account_intake: {Args:{_client_id:string;_step:string;_responses:Json};Returns:undefined};
      accept_extra_quote: {Args:{_id:string;_revision:number};Returns:undefined};
      can_access_portal_post: {Args:{_post_id:string;_permission?:string};Returns:boolean};
      decide_my_account_posts: {Args:{_items:Json};Returns:number};
      create_approval_link: {Args:{_post_id:string;_days?:number};Returns:Json};
      content_flow_settings: {Args:Record<PropertyKey,never>;Returns:Json};
      approve_internal_review: {Args:{_post_id:string;_checklist:Json;_expected_updated_at?:string};Returns:Json};
      return_to_production: {Args:{_post_id:string;_comment:string};Returns:Json};
      public_review: {Args:{_token:string};Returns:Json};
      ig_begin_connect: {Args:{_client_id:string};Returns:string};
      ig_state_client: {Args:{_state:string};Returns:string|null};
      ig_complete_connect: {Args:{_state:string;_profile:Json;_token_enc:string;_expires_in:number;_origin?:string};Returns:string};
      ig_disconnect: {Args:{_client_id:string};Returns:undefined};
      ig_request_sync: {Args:{_client_id:string;_origin?:string};Returns:undefined};
      ig_sync_work: {Args:{_key:string;_connection_id?:string};Returns:Json};
      ig_sync_save: {Args:{_key:string;_payload:Json};Returns:Json};
      ig_continue: {Args:{_key:string;_connection_id:string;_origin?:string};Returns:undefined};
      generate_client_report: {Args:{_client_id:string;_month:string};Returns:string};
      generate_monthly_reports: {Args:{_month:string;_include_internal?:boolean};Returns:number};
      save_client_report: {Args:{_id:string;_comment:string;_next_step:string;_hidden:string[]};Returns:undefined};
      mark_client_report_reviewed: {Args:{_id:string};Returns:undefined};
      client_report_link: {Args:{_id:string};Returns:Json};
      client_report_links: {Args:{_client_id:string};Returns:{report_id:string;token:string;expires_at:string}[]};
      log_client_report_sent: {Args:{_id:string;_channel:string};Returns:undefined};
      due_billing_reminders: {Args:{_key:string;_today?:string};Returns:Json};
      log_billing_reminder: {Args:{_key:string;_charge_id:string;_kind:string;_recipient:string};Returns:undefined};
      public_charge: {Args:{_token:string};Returns:Json};
      public_report_payment: {Args:{_token:string;_path:string;_amount:number;_note?:string};Returns:Json};
      receipt_upload_allowed: {Args:{_path:string};Returns:boolean};
      confirm_charge_payment: {Args:{_charge_id:string;_amount:number;_paid_date:string;_payment_method_id?:string;_accept_difference?:boolean};Returns:string};
      my_charge_links: {Args:never;Returns:{charge_id:string;pay_token:string|null;billing_stage:string;reported_at:string|null}[]};
      start_time_timer: {Args:{_client_id:string;_activity:string;_task_id?:string;_post_id?:string;_label?:string};Returns:Json};
      stop_time_timer: {Args:never;Returns:Json};
      client_hours_summary: {Args:{_client_id:string;_month?:string};Returns:Json};
      profit_report: {Args:{_month:string;_months?:number};Returns:Json};
      public_client_report: {Args:{_token:string};Returns:Json};
      freeze_client: {Args:{_client_id:string;_reason:string;_reason_text:string;_review_date:string;_deliveries:string};Returns:string};
      reactivate_frozen_client: {Args:{_freeze_id:string;_note?:string};Returns:undefined};
      renegotiate_frozen_client: {Args:{_freeze_id:string;_kind:string;_note:string;_installments:Json;_contract_amount?:number|null;_plan_key?:string|null};Returns:number};
      close_frozen_client: {Args:{_freeze_id:string;_note?:string};Returns:undefined};
      postpone_freeze_review: {Args:{_freeze_id:string;_new_date:string;_reason:string};Returns:undefined};
      freeze_report: {Args:{_month:string};Returns:Json};
      close_client_exit_now: {Args:{_exit_id:string};Returns:undefined};
      retention_exit_report: {Args:Record<PropertyKey,never>;Returns:Json};
      public_client_report_opened: {Args:{_token:string};Returns:undefined};
      ig_confirm_link: {Args:{_media_id:string;_post_id:string|null};Returns:undefined};
      set_post_instagram_link: {Args:{_post_id:string;_permalink:string};Returns:undefined};
      public_link_meta: {Args:{_token:string;_name?:string};Returns:Json};
      public_link_open: {Args:{_token:string;_visitor:string;_name?:string};Returns:undefined};
      public_pilot_survey: {Args:{_token:string;_name:string;_had_doubt:boolean|null;_doubt_text:string|null;_ease:number|null;_would_use:string|null};Returns:undefined};
      pilot_report: {Args:{_client_id:string};Returns:Json};
      public_decide: {Args:{_token:string;_post_id:string;_decision:Database["public"]["Enums"]["approval_decision"];_name:string;_feedback?:string;_expected_updated_at?:string};Returns:Json};
      public_approve_all: {Args:{_token:string;_name:string;_items:Json};Returns:number};
      create_month_link: {Args:{_client_id:string;_month:string;_days?:number};Returns:Json};
      log_approval_send: {Args:{_client_id:string;_month:string;_link_id:string|null;_channel:string;_recipient:string|null;_message:string;_kind?:string};Returns:string};
      record_external_decision: {Args:{_post_id:string;_decision:Database["public"]["Enums"]["approval_decision"];_source:string;_note?:string;_feedback?:string};Returns:Json};
      approval_metrics: {Args:{_client_id:string};Returns:Json};
      due_client_reminders: {Args:{_key:string};Returns:Json};
      log_client_reminder: {Args:{_key:string;_send_id:string;_link_id:string;_recipient:string};Returns:undefined};
      get_approval_link_post: {Args:{_token:string};Returns:Json};
      decide_approval_link: {Args:{_token:string;_expected_updated_at:string;_decision:Database["public"]["Enums"]["approval_decision"];_feedback?:string};Returns:Json};
      get_post_review_history: {Args:{_post_id:string};Returns:Json};
      get_shared_post_versions: { Args: { _post_id:string }; Returns:Json };
      convert_commercial_proposal: { Args: { _id:string; _expected_updated_at:string; _existing_client_id?:string; _auto_billing?:boolean }; Returns:string };
      sync_client_onboarding: { Args: { _client_id:string }; Returns:number };

      initialize_client_onboarding: { Args: { _client_id:string }; Returns: undefined };
      get_monthly_report_metrics: { Args: { _client_id:string; _month:string }; Returns: Json };
      publish_monthly_report: { Args: { _client_id:string; _month:string; _expected_updated_at:string }; Returns: string };

      get_retention_staff: { Args: Record<PropertyKey, never>; Returns: { id: string; name: string }[] };
      refresh_retention_queue: { Args: Record<PropertyKey, never>; Returns: number };
      decide_my_account_post: { Args: { _post_id: string; _expected_updated_at: string; _decision: Database["public"]["Enums"]["approval_decision"]; _feedback?: string }; Returns: Json };
      get_my_account_workspace: { Args: Record<PropertyKey, never>; Returns: Json };
      auto_publish_scheduled_posts: { Args: never; Returns: undefined }
      can_finance: { Args: { _action?: string }; Returns: boolean }
      close_post_month: {
        Args: { _client_id: string; _month: number; _year: number }
        Returns: {
          adjustment: number
          adjustment_note: string | null
          balance: number
          client_id: string
          closed_at: string | null
          contracted: number
          created_at: string
          id: string
          month: number
          notes: string | null
          previous_balance: number
          updated_at: string
          used: number
          year: number
        }
        SetofOptions: {
          from: "*"
          to: "client_post_ledger"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      close_previous_post_month: { Args: never; Returns: number }
      generate_recurring_charges: { Args: never; Returns: number }
      generate_recurring_transactions: { Args: never; Returns: number }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      my_permissions: {
        Args: never
        Returns: {
          action: string
          module_key: string
        }[]
      }
      notify_client_deadlines: { Args: never; Returns: undefined }
      notify_overdue_and_upcoming: { Args: never; Returns: undefined }
      post_month_usage: {
        Args: { _client_id: string; _month: number; _year: number }
        Returns: number
      }
      post_previous_balance: {
        Args: { _client_id: string; _month: number; _year: number }
        Returns: number
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      user_has_permission: {
        Args: { _action?: string; _module: string; _user_id: string }
        Returns: boolean
      }
      user_owns_course: {
        Args: { _course_id: string; _user_id: string }
        Returns: boolean
      }
      vault_create_credential:
        | {
            Args: {
              _client_id?: string
              _notes?: string
              _password: string
              _platform: string
              _url?: string
              _username: string
            }
            Returns: string
          }
        | {
            Args: {
              _backup_codes?: string
              _client_id?: string
              _has_2fa?: boolean
              _notes?: string
              _password: string
              _platform: string
              _url?: string
              _username: string
            }
            Returns: string
          }
      vault_reveal_backup_codes: { Args: { _id: string }; Returns: string }
      vault_reveal_password: { Args: { _id: string }; Returns: string }
      vault_update_credential:
        | {
            Args: {
              _client_id: string
              _id: string
              _notes: string
              _password: string
              _platform: string
              _url: string
              _username: string
            }
            Returns: undefined
          }
        | {
            Args: {
              _backup_codes?: string
              _client_id: string
              _has_2fa?: boolean
              _id: string
              _notes: string
              _password: string
              _platform: string
              _url: string
              _username: string
            }
            Returns: undefined
          }
    }
    Enums: {
      app_role: "administrator" | "team" | "client"
      approval_decision:
        | "pending"
        | "approved"
        | "rejected"
        | "changes_requested"
      client_journey_stage:
        | "closing"
        | "kickoff"
        | "onboarding"
        | "ongoing"
        | "renewal"
        | "offboarded"
      client_status: "active" | "inactive" | "paused" | "prospect"
      file_category:
        | "logos"
        | "fotos"
        | "videos"
        | "criativos"
        | "documentos"
        | "branding"
        | "briefing"
        | "contrato"
        | "relatorios"
        | "projeto_perfil"
      finance_contract_status: "active" | "pending" | "ended" | "cancelled"
      finance_periodicity:
        | "once"
        | "monthly"
        | "quarterly"
        | "semiannual"
        | "annual"
      finance_status: "pending" | "paid" | "overdue" | "cancelled" | "negotiation"
      finance_type: "income" | "expense"
      landing_page_status:
        | "development"
        | "review"
        | "published"
        | "paused"
        | "planning"
        | "ended"
      post_status:
        | "idea"
        | "production"
        | "recording"
        | "review"
        | "approved"
        | "to_schedule"
        | "scheduled"
        | "published"
        | "rejected"
        | "archived"
        | "changes_requested"
        | "editing"
      task_priority: "low" | "medium" | "high" | "urgent"
      task_status: "todo" | "production" | "waiting_client" | "review" | "done"
      traffic_campaign_status: "setup" | "active" | "paused" | "ended"
      traffic_lead_stage:
        | "new"
        | "first_contact"
        | "in_service"
        | "proposal"
        | "client"
        | "lost"
      traffic_objective:
        | "leads"
        | "conversions"
        | "whatsapp"
        | "messages"
        | "traffic"
        | "awareness"
        | "sales"
      traffic_platform:
        | "meta_ads"
        | "google_ads"
        | "tiktok_ads"
        | "linkedin_ads"
        | "other"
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
      app_role: ["administrator", "team", "client"],
      approval_decision: [
        "pending",
        "approved",
        "rejected",
        "changes_requested",
      ],
      client_journey_stage: [
        "closing",
        "kickoff",
        "onboarding",
        "ongoing",
        "renewal",
        "offboarded",
      ],
      client_status: ["active", "inactive", "paused", "prospect"],
      file_category: [
        "logos",
        "fotos",
        "videos",
        "criativos",
        "documentos",
        "branding",
        "briefing",
        "contrato",
        "relatorios",
        "projeto_perfil",
      ],
      finance_contract_status: ["active", "pending", "ended", "cancelled"],
      finance_periodicity: [
        "once",
        "monthly",
        "quarterly",
        "semiannual",
        "annual",
      ],
      finance_status: ["pending", "paid", "overdue", "cancelled", "negotiation"],
      finance_type: ["income", "expense"],
      landing_page_status: [
        "development",
        "review",
        "published",
        "paused",
        "planning",
        "ended",
      ],
      post_status: [
        "idea",
        "production",
        "recording",
        "review",
        "approved",
        "to_schedule",
        "scheduled",
        "published",
        "rejected",
        "archived",
        "changes_requested",
        "editing",
      ],
      task_priority: ["low", "medium", "high", "urgent"],
      task_status: ["todo", "production", "waiting_client", "review", "done"],
      traffic_campaign_status: ["setup", "active", "paused", "ended"],
      traffic_lead_stage: [
        "new",
        "first_contact",
        "in_service",
        "proposal",
        "client",
        "lost",
      ],
      traffic_objective: [
        "leads",
        "conversions",
        "whatsapp",
        "messages",
        "traffic",
        "awareness",
        "sales",
      ],
      traffic_platform: [
        "meta_ads",
        "google_ads",
        "tiktok_ads",
        "linkedin_ads",
        "other",
      ],
    },
  },
} as const
