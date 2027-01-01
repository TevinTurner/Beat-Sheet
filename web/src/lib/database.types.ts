// Generated from the database schema (Supabase type generator), trimmed to the public schema.
// Regenerate after each migration.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      series: {
        Row: { id: string; owner_id: string; title: string; description: string | null; default_watermark_id: string | null; frame: "vertical" | "wide"; deleted_at: string | null; created_at: string };
        Insert: { id?: string; owner_id?: string; title: string; description?: string | null; default_watermark_id?: string | null; frame?: "vertical" | "wide"; deleted_at?: string | null; created_at?: string };
        Update: { id?: string; owner_id?: string; title?: string; description?: string | null; default_watermark_id?: string | null; frame?: "vertical" | "wide"; deleted_at?: string | null; created_at?: string };
        Relationships: [];
      };
      seasons: {
        Row: { id: string; owner_id: string; series_id: string; number: number; created_at: string };
        Insert: { id?: string; owner_id?: string; series_id: string; number: number; created_at?: string };
        Update: { id?: string; owner_id?: string; series_id?: string; number?: number; created_at?: string };
        Relationships: [];
      };
      episodes: {
        Row: { id: string; owner_id: string; season_id: string; number: number; title: string | null; synopsis: string | null; ready_at: string | null; posted_on: string | null; posted_tiktok: boolean; posted_instagram: boolean; script_confirmed_hash: string | null; created_at: string };
        Insert: { id?: string; owner_id?: string; season_id: string; number: number; title?: string | null; synopsis?: string | null; ready_at?: string | null; posted_on?: string | null; posted_tiktok?: boolean; posted_instagram?: boolean; script_confirmed_hash?: string | null; created_at?: string };
        Update: { id?: string; owner_id?: string; season_id?: string; number?: number; title?: string | null; synopsis?: string | null; ready_at?: string | null; posted_on?: string | null; posted_tiktok?: boolean; posted_instagram?: boolean; script_confirmed_hash?: string | null; created_at?: string };
        Relationships: [];
      };
      collections: {
        Row: { id: string; owner_id: string; name: string; created_at: string };
        Insert: { id?: string; owner_id?: string; name: string; created_at?: string };
        Update: { id?: string; owner_id?: string; name?: string; created_at?: string };
        Relationships: [];
      };
      collection_files: {
        Row: { collection_id: string; file_id: string; owner_id: string; added_at: string };
        Insert: { collection_id: string; file_id: string; owner_id?: string; added_at?: string };
        Update: { collection_id?: string; file_id?: string; owner_id?: string; added_at?: string };
        Relationships: [];
      };
      files: {
        Row: { id: string; owner_id: string; kind: string; series_id: string | null; season_id: string | null; episode_id: string | null; original_name: string; storage_path: string; mime_type: string; size_bytes: number; status: string; reject_reason: string | null; created_at: string; ready_at: string | null; note: string | null; thumb_path: string | null; preview_path: string | null; preview_status: string | null; source_file_id: string | null; deleted_at: string | null; replaces_id: string | null; content_hash: string | null };
        Insert: { id?: string; owner_id?: string; kind: string; series_id?: string | null; season_id?: string | null; episode_id?: string | null; original_name: string; storage_path: string; mime_type: string; size_bytes: number; status?: string; reject_reason?: string | null; created_at?: string; ready_at?: string | null; note?: string | null; thumb_path?: string | null; preview_path?: string | null; preview_status?: string | null; source_file_id?: string | null; deleted_at?: string | null; replaces_id?: string | null; content_hash?: string | null };
        Update: { id?: string; owner_id?: string; kind?: string; series_id?: string | null; season_id?: string | null; episode_id?: string | null; original_name?: string; storage_path?: string; mime_type?: string; size_bytes?: number; status?: string; reject_reason?: string | null; created_at?: string; ready_at?: string | null; note?: string | null; thumb_path?: string | null; preview_path?: string | null; preview_status?: string | null; source_file_id?: string | null; deleted_at?: string | null; replaces_id?: string | null; content_hash?: string | null };
        Relationships: [];
      };
      transcripts: {
        Row: { id: string; owner_id: string; file_id: string; status: string; error: string | null; result: Json | null; tool: string | null; updated_at: string };
        Insert: { id?: string; owner_id: string; file_id: string; status?: string; error?: string | null; result?: Json | null; tool?: string | null; updated_at?: string };
        Update: { id?: string; owner_id?: string; file_id?: string; status?: string; error?: string | null; result?: Json | null; tool?: string | null; updated_at?: string };
        Relationships: [{ foreignKeyName: "transcripts_file_id_fkey"; columns: ["file_id"]; isOneToOne: true; referencedRelation: "files"; referencedColumns: ["id"] }];
      };
      series_fonts: {
        Row: { id: string; owner_id: string; series_id: string; role: "title" | "companion"; source: "google" | "file"; family: string; storage_path: string; size_bytes: number | null; ready: boolean; created_at: string };
        Insert: { id?: string; owner_id?: string; series_id: string; role: "title" | "companion"; source: "google" | "file"; family: string; storage_path: string; size_bytes?: number | null; ready?: boolean; created_at?: string };
        Update: { id?: string; owner_id?: string; series_id?: string; role?: "title" | "companion"; source?: "google" | "file"; family?: string; storage_path?: string; size_bytes?: number | null; ready?: boolean; created_at?: string };
        Relationships: [];
      };
      watermarks: {
        Row: { id: string; owner_id: string; name: string; storage_path: string | null; width_px: number | null; height_px: number | null; size_pct: number; opacity_pct: number; placement: string; is_default: boolean; created_at: string };
        Insert: { id?: string; owner_id?: string; name: string; storage_path?: string | null; width_px?: number | null; height_px?: number | null; size_pct?: number; opacity_pct?: number; placement?: string; is_default?: boolean; created_at?: string };
        Update: { id?: string; owner_id?: string; name?: string; storage_path?: string | null; width_px?: number | null; height_px?: number | null; size_pct?: number; opacity_pct?: number; placement?: string; is_default?: boolean; created_at?: string };
        Relationships: [];
      };
      watermark_jobs: {
        Row: { id: string; owner_id: string; file_id: string; watermark_id: string | null; size_pct: number; opacity_pct: number; placement: string; status: string; error: string | null; result_file_id: string | null; layout: Json | null; created_at: string; updated_at: string };
        Insert: { id?: string; owner_id?: string; file_id: string; watermark_id?: string | null; size_pct: number; opacity_pct: number; placement: string; status?: string; error?: string | null; result_file_id?: string | null; layout?: Json | null; created_at?: string; updated_at?: string };
        Update: { id?: string; owner_id?: string; file_id?: string; watermark_id?: string | null; size_pct?: number; opacity_pct?: number; placement?: string; status?: string; error?: string | null; result_file_id?: string | null; layout?: Json | null; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      media_readings: {
        Row: { id: string; owner_id: string; file_id: string; what: string; status: string; error: string | null; result: Json | null; tool: string | null; updated_at: string };
        Insert: { id?: string; owner_id: string; file_id: string; what: string; status?: string; error?: string | null; result?: Json | null; tool?: string | null; updated_at?: string };
        Update: { id?: string; owner_id?: string; file_id?: string; what?: string; status?: string; error?: string | null; result?: Json | null; tool?: string | null; updated_at?: string };
        Relationships: [];
      };
      ai_usage: {
        Row: { id: string; owner_id: string; created_at: string; purpose: string; label: string; file_id: string | null; model: string; batch: boolean; status: string; estimate_usd: number; cost_usd: number; input_tokens: number; output_tokens: number; cache_read_tokens: number; cache_write_tokens: number; error: string | null; settled_at: string | null };
        Insert: { id?: string; owner_id: string; created_at?: string; purpose: string; label: string; file_id?: string | null; model: string; batch?: boolean; status?: string; estimate_usd: number; cost_usd?: number; input_tokens?: number; output_tokens?: number; cache_read_tokens?: number; cache_write_tokens?: number; error?: string | null; settled_at?: string | null };
        Update: { id?: string; owner_id?: string; created_at?: string; purpose?: string; label?: string; file_id?: string | null; model?: string; batch?: boolean; status?: string; estimate_usd?: number; cost_usd?: number; input_tokens?: number; output_tokens?: number; cache_read_tokens?: number; cache_write_tokens?: number; error?: string | null; settled_at?: string | null };
        Relationships: [];
      };
      story_notes: {
        Row: { id: string; owner_id: string; file_id: string; series_id: string; status: string; error: string | null; notes: Json | null; model: string | null; usage_id: string | null; updated_at: string };
        Insert: { id?: string; owner_id: string; file_id: string; series_id: string; status?: string; error?: string | null; notes?: Json | null; model?: string | null; usage_id?: string | null; updated_at?: string };
        Update: { id?: string; owner_id?: string; file_id?: string; series_id?: string; status?: string; error?: string | null; notes?: Json | null; model?: string | null; usage_id?: string | null; updated_at?: string };
        Relationships: [];
      };
      cuts: {
        Row: { id: string; owner_id: string; series_id: string; title: string; mode: string; episode_ids: string[]; song_file_id: string | null; reveal: string; platform: string; angle: string | null; created_at: string; updated_at: string; job: string | null; job_status: string | null; job_error: string | null; job_usage_id: string | null; job_updated_at: string | null; angles: Json | null; pool: Json | null };
        Insert: { id?: string; owner_id?: string; series_id: string; title: string; mode: string; episode_ids: string[]; song_file_id?: string | null; reveal?: string; platform?: string; angle?: string | null; created_at?: string; updated_at?: string; job?: string | null; job_status?: string | null; job_error?: string | null; job_usage_id?: string | null; job_updated_at?: string | null; angles?: Json | null; pool?: Json | null };
        Update: { id?: string; owner_id?: string; series_id?: string; title?: string; mode?: string; episode_ids?: string[]; song_file_id?: string | null; reveal?: string; platform?: string; angle?: string | null; created_at?: string; updated_at?: string; job?: string | null; job_status?: string | null; job_error?: string | null; job_usage_id?: string | null; job_updated_at?: string | null; angles?: Json | null; pool?: Json | null };
        Relationships: [];
      };
      cut_versions: {
        Row: { id: string; owner_id: string; cut_id: string; number: number; made_by: string; cut: Json; created_at: string };
        Insert: { id?: string; owner_id?: string; cut_id: string; number: number; made_by: string; cut: Json; created_at?: string };
        Update: { id?: string; owner_id?: string; cut_id?: string; number?: number; made_by?: string; cut?: Json; created_at?: string };
        Relationships: [];
      };
      shot_notes: {
        Row: { id: string; owner_id: string; file_id: string; episode_id: string | null; script_file_id: string | null; status: string; error: string | null; notes: Json | null; model: string | null; batch_id: string | null; usage_id: string | null; updated_at: string };
        Insert: { id?: string; owner_id: string; file_id: string; episode_id?: string | null; script_file_id?: string | null; status?: string; error?: string | null; notes?: Json | null; model?: string | null; batch_id?: string | null; usage_id?: string | null; updated_at?: string };
        Update: { id?: string; owner_id?: string; file_id?: string; episode_id?: string | null; script_file_id?: string | null; status?: string; error?: string | null; notes?: Json | null; model?: string | null; batch_id?: string | null; usage_id?: string | null; updated_at?: string };
        Relationships: [];
      };
      script_readings: {
        Row: { id: string; owner_id: string; file_id: string; series_id: string; parser: number; season_number: number | null; outline: Json; reading: Json; warnings: string[]; read_at: string };
        Insert: { id?: string; owner_id?: string; file_id: string; series_id: string; parser: number; season_number?: number | null; outline: Json; reading: Json; warnings?: string[]; read_at?: string };
        Update: { id?: string; owner_id?: string; file_id?: string; series_id?: string; parser?: number; season_number?: number | null; outline?: Json; reading?: Json; warnings?: string[]; read_at?: string };
        Relationships: [];
      };
      settings: {
        Row: { owner_id: string; data: Json; updated_at: string };
        Insert: { owner_id?: string; data?: Json; updated_at?: string };
        Update: { owner_id?: string; data?: Json; updated_at?: string };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

export type Row<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
