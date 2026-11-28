export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string;
          avatar_url: string | null;
          job_title: string | null;
          department: string | null;
          onboarding_completed: boolean;
          default_organization_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name?: string;
          avatar_url?: string | null;
          job_title?: string | null;
          department?: string | null;
          onboarding_completed?: boolean;
          default_organization_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          full_name?: string;
          avatar_url?: string | null;
          job_title?: string | null;
          department?: string | null;
          onboarding_completed?: boolean;
          default_organization_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profiles_default_organization_id_fkey';
            columns: ['default_organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      organizations: {
        Row: {
          id: string;
          name: string;
          slug: string;
          company_size: string | null;
          industry: string | null;
          onboarding_metadata: Json;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          company_size?: string | null;
          industry?: string | null;
          onboarding_metadata?: Json;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          company_size?: string | null;
          industry?: string | null;
          onboarding_metadata?: Json;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      organization_members: {
        Row: {
          id: string;
          organization_id: string;
          user_id: string;
          role: Database['public']['Enums']['organization_role'];
          department: string | null;
          invited_by: string | null;
          joined_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          user_id: string;
          role?: Database['public']['Enums']['organization_role'];
          department?: string | null;
          invited_by?: string | null;
          joined_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          user_id?: string;
          role?: Database['public']['Enums']['organization_role'];
          department?: string | null;
          invited_by?: string | null;
          joined_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'organization_members_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'organization_members_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      organization_invitations: {
        Row: {
          id: string;
          organization_id: string;
          email: string;
          role: Database['public']['Enums']['organization_role'];
          invite_code: string;
          invited_by: string;
          accepted_by: string | null;
          accepted_at: string | null;
          expires_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          email: string;
          role?: Database['public']['Enums']['organization_role'];
          invite_code?: string;
          invited_by: string;
          accepted_by?: string | null;
          accepted_at?: string | null;
          expires_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          email?: string;
          role?: Database['public']['Enums']['organization_role'];
          invite_code?: string;
          invited_by?: string;
          accepted_by?: string | null;
          accepted_at?: string | null;
          expires_at?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'organization_invitations_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      connected_sources: {
        Row: {
          id: string;
          organization_id: string;
          source_type: Database['public']['Enums']['connected_source_type'];
          name: string;
          status: Database['public']['Enums']['connected_source_status'];
          config_metadata: Json;
          last_synced_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          source_type: Database['public']['Enums']['connected_source_type'];
          name: string;
          status?: Database['public']['Enums']['connected_source_status'];
          config_metadata?: Json;
          last_synced_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          source_type?: Database['public']['Enums']['connected_source_type'];
          name?: string;
          status?: Database['public']['Enums']['connected_source_status'];
          config_metadata?: Json;
          last_synced_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'connected_sources_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      documents: {
        Row: {
          id: string;
          organization_id: string;
          source_id: string | null;
          title: string;
          file_name: string;
          mime_type: string;
          file_size_bytes: number;
          storage_path: string;
          category: string | null;
          tags: string[];
          status: Database['public']['Enums']['document_status'];
          processing_error: string | null;
          chunk_count: number;
          checksum_sha256: string | null;
          uploaded_by: string | null;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          source_id?: string | null;
          title: string;
          file_name: string;
          mime_type: string;
          file_size_bytes: number;
          storage_path: string;
          category?: string | null;
          tags?: string[];
          status?: Database['public']['Enums']['document_status'];
          processing_error?: string | null;
          chunk_count?: number;
          checksum_sha256?: string | null;
          uploaded_by: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          source_id?: string | null;
          title?: string;
          file_name?: string;
          mime_type?: string;
          file_size_bytes?: number;
          storage_path?: string;
          category?: string | null;
          tags?: string[];
          status?: Database['public']['Enums']['document_status'];
          processing_error?: string | null;
          chunk_count?: number;
          checksum_sha256?: string | null;
          uploaded_by?: string;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'documents_organization_id_fkey';
            columns: ['organization_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      document_chunks: {
        Row: {
          id: string;
          organization_id: string;
          document_id: string;
          chunk_index: number;
          content: string;
          token_count: number | null;
          metadata: Json;
          embedding: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          document_id: string;
          chunk_index: number;
          content: string;
          token_count?: number | null;
          metadata?: Json;
          embedding?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          document_id?: string;
          chunk_index?: number;
          content?: string;
          token_count?: number | null;
          metadata?: Json;
          embedding?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'document_chunks_document_same_org_fkey';
            columns: ['organization_id', 'document_id'];
            isOneToOne: false;
            referencedRelation: 'documents';
            referencedColumns: ['organization_id', 'id'];
          },
        ];
      };
      projects: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          code: string | null;
          description: string | null;
          status: Database['public']['Enums']['project_status'];
          priority: Database['public']['Enums']['project_priority'];
          owner_id: string | null;
          start_date: string | null;
          target_date: string | null;
          pending_items: Json;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          code?: string | null;
          description?: string | null;
          status?: Database['public']['Enums']['project_status'];
          priority?: Database['public']['Enums']['project_priority'];
          owner_id?: string | null;
          start_date?: string | null;
          target_date?: string | null;
          pending_items?: Json;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          code?: string | null;
          description?: string | null;
          status?: Database['public']['Enums']['project_status'];
          priority?: Database['public']['Enums']['project_priority'];
          owner_id?: string | null;
          start_date?: string | null;
          target_date?: string | null;
          pending_items?: Json;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      decisions: {
        Row: {
          id: string;
          organization_id: string;
          project_id: string | null;
          title: string;
          description: string;
          decision_date: string;
          owner_id: string | null;
          rationale: string;
          expected_outcome: string | null;
          status: Database['public']['Enums']['decision_status'];
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          project_id?: string | null;
          title: string;
          description: string;
          decision_date?: string;
          owner_id?: string | null;
          rationale: string;
          expected_outcome?: string | null;
          status?: Database['public']['Enums']['decision_status'];
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          project_id?: string | null;
          title?: string;
          description?: string;
          decision_date?: string;
          owner_id?: string | null;
          rationale?: string;
          expected_outcome?: string | null;
          status?: Database['public']['Enums']['decision_status'];
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      processes: {
        Row: {
          id: string;
          organization_id: string;
          title: string;
          category: string;
          summary: string;
          steps: Json;
          owner_id: string | null;
          status: Database['public']['Enums']['process_status'];
          version: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          title: string;
          category: string;
          summary: string;
          steps?: Json;
          owner_id?: string | null;
          status?: Database['public']['Enums']['process_status'];
          version?: number;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          title?: string;
          category?: string;
          summary?: string;
          steps?: Json;
          owner_id?: string | null;
          status?: Database['public']['Enums']['process_status'];
          version?: number;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      conversations: {
        Row: {
          id: string;
          organization_id: string;
          created_by: string;
          title: string;
          context_project_id: string | null;
          is_demo: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          created_by: string;
          title?: string;
          context_project_id?: string | null;
          is_demo?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          created_by?: string;
          title?: string;
          context_project_id?: string | null;
          is_demo?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          id: string;
          organization_id: string;
          conversation_id: string;
          sender_type: Database['public']['Enums']['message_sender_type'];
          sender_user_id: string | null;
          content: string;
          structured_response: Json | null;
          citations: Json;
          engine_used: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          conversation_id: string;
          sender_type: Database['public']['Enums']['message_sender_type'];
          sender_user_id?: string | null;
          content: string;
          structured_response?: Json | null;
          citations?: Json;
          engine_used?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          conversation_id?: string;
          sender_type?: Database['public']['Enums']['message_sender_type'];
          sender_user_id?: string | null;
          content?: string;
          structured_response?: Json | null;
          citations?: Json;
          engine_used?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      project_documents: {
        Row: {
          organization_id: string;
          project_id: string;
          document_id: string;
          linked_by: string | null;
          created_at: string;
        };
        Insert: {
          organization_id: string;
          project_id: string;
          document_id: string;
          linked_by?: string | null;
          created_at?: string;
        };
        Update: {
          organization_id?: string;
          project_id?: string;
          document_id?: string;
          linked_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      decision_documents: {
        Row: {
          organization_id: string;
          decision_id: string;
          document_id: string;
          linked_by: string | null;
          created_at: string;
        };
        Insert: {
          organization_id: string;
          decision_id: string;
          document_id: string;
          linked_by?: string | null;
          created_at?: string;
        };
        Update: {
          organization_id?: string;
          decision_id?: string;
          document_id?: string;
          linked_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      process_documents: {
        Row: {
          organization_id: string;
          process_id: string;
          document_id: string;
          linked_by: string | null;
          created_at: string;
        };
        Insert: {
          organization_id: string;
          process_id: string;
          document_id: string;
          linked_by?: string | null;
          created_at?: string;
        };
        Update: {
          organization_id?: string;
          process_id?: string;
          document_id?: string;
          linked_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      activity_logs: {
        Row: {
          id: string;
          organization_id: string;
          actor_id: string | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          actor_id?: string | null;
          action: string;
          entity_type: string;
          entity_id?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          actor_id?: string | null;
          action?: string;
          entity_type?: string;
          entity_id?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_org_member: {
        Args: { p_org_id: string };
        Returns: boolean;
      };
      has_org_role: {
        Args: {
          p_org_id: string;
          p_roles: Database['public']['Enums']['organization_role'][];
        };
        Returns: boolean;
      };
      can_read_profile: {
        Args: { p_profile_id: string };
        Returns: boolean;
      };
      create_organization_with_owner: {
        Args: {
          p_name: string;
          p_slug: string;
          p_company_size?: string | null;
          p_industry?: string | null;
          p_department?: string | null;
          p_job_title?: string | null;
          p_full_name?: string | null;
          p_onboarding_metadata?: Json;
        };
        Returns: Database['public']['Tables']['organizations']['Row'];
      };
      accept_organization_invitation: {
        Args: {
          p_invite_code: string;
          p_full_name?: string | null;
          p_job_title?: string | null;
          p_department?: string | null;
        };
        Returns: Database['public']['Tables']['organization_members']['Row'];
      };
      soft_delete_document: {
        Args: { p_document_id: string };
        Returns: boolean;
      };
      save_document_chunks: {
        Args: { p_document_id: string; p_chunks: Json };
        Returns: number;
      };
      mark_document_processing_failed: {
        Args: { p_document_id: string; p_error_message: string };
        Returns: boolean;
      };
      search_organization_chunks: {
        Args: {
          p_organization_id: string;
          p_query_text: string;
          p_query_embedding?: string | null;
          p_match_count?: number;
        };
        Returns: {
          chunk_id: string;
          document_id: string;
          document_title: string;
          document_file_name: string;
          document_category: string | null;
          chunk_index: number;
          content: string;
          metadata: Json;
          fts_rank: number;
          vector_similarity: number;
          combined_score: number;
        }[];
      };
    };
    Enums: {
      organization_role: 'owner' | 'admin' | 'member' | 'viewer';
      document_status: 'uploaded' | 'processing' | 'indexed' | 'failed';
      connected_source_type:
        | 'manual_upload'
        | 'mycelium_graph'
        | 'notion'
        | 'google_drive'
        | 'slack'
        | 'custom';
      connected_source_status: 'active' | 'pending_setup' | 'error' | 'disabled';
      project_status: 'planning' | 'active' | 'at_risk' | 'on_hold' | 'completed' | 'archived';
      project_priority: 'low' | 'medium' | 'high' | 'critical';
      decision_status: 'proposed' | 'approved' | 'superseded' | 'reverted';
      process_status: 'draft' | 'active' | 'deprecated';
      message_sender_type: 'user' | 'assistant' | 'system';
    };
    CompositeTypes: Record<string, never>;
  };
};
