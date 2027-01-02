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
        Row: { id: string; owner_id: string; season_id: string; number: number; title: string | null; synopsis: string | null; ready_at: string | null; posted_on: string | null; posted_tiktok: boolean; posted_instagram: boolean; created_at: string };
        Insert: { id?: string; owner_id?: string; season_id: string; number: number; title?: string | null; synopsis?: string | null; ready_at?: string | null; posted_on?: string | null; posted_tiktok?: boolean; posted_instagram?: boolean; created_at?: string };
        Update: { id?: string; owner_id?: string; season_id?: string; number?: number; title?: string | null; synopsis?: string | null; ready_at?: string | null; posted_on?: string | null; posted_tiktok?: boolean; posted_instagram?: boolean; created_at?: string };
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
        Row: { id: string; owner_id: string; kind: string; series_id: string | null; season_id: string | null; episode_id: string | null; original_name: string; storage_path: string; mime_type: string; size_bytes: number; status: string; reject_reason: string | null; created_at: string; ready_at: string | null; note: string | null; thumb_path: string | null; preview_path: string | null; preview_status: string | null; source_file_id: string | null; deleted_at: string | null; replaces_id: string | null; content_hash: string | null; source_site: string | null };
        Insert: { id?: string; owner_id?: string; kind: string; series_id?: string | null; season_id?: string | null; episode_id?: string | null; original_name: string; storage_path: string; mime_type: string; size_bytes: number; status?: string; reject_reason?: string | null; created_at?: string; ready_at?: string | null; note?: string | null; thumb_path?: string | null; preview_path?: string | null; preview_status?: string | null; source_file_id?: string | null; deleted_at?: string | null; replaces_id?: string | null; content_hash?: string | null; source_site?: string | null };
        Update: { id?: string; owner_id?: string; kind?: string; series_id?: string | null; season_id?: string | null; episode_id?: string | null; original_name?: string; storage_path?: string; mime_type?: string; size_bytes?: number; status?: string; reject_reason?: string | null; created_at?: string; ready_at?: string | null; note?: string | null; thumb_path?: string | null; preview_path?: string | null; preview_status?: string | null; source_file_id?: string | null; deleted_at?: string | null; replaces_id?: string | null; content_hash?: string | null; source_site?: string | null };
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
        Row: { id: string; owner_id: string; file_id: string; episode_id: string | null; status: string; error: string | null; notes: Json | null; model: string | null; batch_id: string | null; usage_id: string | null; updated_at: string };
        Insert: { id?: string; owner_id: string; file_id: string; episode_id?: string | null; status?: string; error?: string | null; notes?: Json | null; model?: string | null; batch_id?: string | null; usage_id?: string | null; updated_at?: string };
        Update: { id?: string; owner_id?: string; file_id?: string; episode_id?: string | null; status?: string; error?: string | null; notes?: Json | null; model?: string | null; batch_id?: string | null; usage_id?: string | null; updated_at?: string };
        Relationships: [];
      };
      spoiler_marks: {
        Row: { id: string; owner_id: string; file_id: string; turn_at: number | null; ending_at: number | null; shots: Json; updated_at: string };
        Insert: { id?: string; owner_id?: string; file_id: string; turn_at?: number | null; ending_at?: number | null; shots?: Json; updated_at?: string };
        Update: { id?: string; owner_id?: string; file_id?: string; turn_at?: number | null; ending_at?: number | null; shots?: Json; updated_at?: string };
        Relationships: [];
      };
      trope_playbooks: {
        Row: { id: string; owner_id: string; trope: string; playbook: Json; sources: Json; researched_at: string };
        Insert: { id?: string; owner_id?: string; trope: string; playbook: Json; sources?: Json; researched_at?: string };
        Update: { id?: string; owner_id?: string; trope?: string; playbook?: Json; sources?: Json; researched_at?: string };
        Relationships: [];
      };
      inspo_readings: {
        Row: { id: string; owner_id: string; source: string; file_id: string | null; reading: Json; created_at: string };
        Insert: { id?: string; owner_id?: string; source: string; file_id?: string | null; reading: Json; created_at?: string };
        Update: { id?: string; owner_id?: string; source?: string; file_id?: string | null; reading?: Json; created_at?: string };
        Relationships: [];
      };
      director_jobs: {
        Row: { id: string; owner_id: string; cut_id: string; kind: string; status: string; attempt: number; input: Json; answer: Json | null; result: Json | null; error: string | null; usage_id: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; owner_id?: string; cut_id: string; kind: string; status?: string; attempt?: number; input: Json; answer?: Json | null; result?: Json | null; error?: string | null; usage_id?: string | null; created_at?: string; updated_at?: string };
        Update: { id?: string; owner_id?: string; cut_id?: string; kind?: string; status?: string; attempt?: number; input?: Json; answer?: Json | null; result?: Json | null; error?: string | null; usage_id?: string | null; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      key_art_frames: {
        Row: { id: string; owner_id: string; file_id: string; at_sec: number | null; path: string | null; width: number; height: number; faces: Json; reading: Json | null; kept_out: boolean; created_at: string };
        Insert: { id?: string; owner_id?: string; file_id: string; at_sec?: number | null; path?: string | null; width: number; height: number; faces?: Json; reading?: Json | null; kept_out?: boolean; created_at?: string };
        Update: { id?: string; owner_id?: string; file_id?: string; at_sec?: number | null; path?: string | null; width?: number; height?: number; faces?: Json; reading?: Json | null; kept_out?: boolean; created_at?: string };
        Relationships: [];
      };
      key_art_rounds: {
        Row: { id: string; owner_id: string; cut_id: string; kind: string; take: number; items: Json; picked: string | null; created_at: string };
        Insert: { id?: string; owner_id?: string; cut_id: string; kind: string; take: number; items: Json; picked?: string | null; created_at?: string };
        Update: { id?: string; owner_id?: string; cut_id?: string; kind?: string; take?: number; items?: Json; picked?: string | null; created_at?: string };
        Relationships: [];
      };
      soul_merges: {
        Row: { id: string; owner_id: string; series_id: string; character_a_still_id: string; character_b_still_id: string; location: string; wardrobe_mode: string; custom_wardrobe: string | null; expression_and_blocking: string; compiled_prompt: string; uploaded_still_id: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; owner_id?: string; series_id: string; character_a_still_id: string; character_b_still_id: string; location: string; wardrobe_mode: string; custom_wardrobe?: string | null; expression_and_blocking: string; compiled_prompt: string; uploaded_still_id?: string | null; created_at?: string; updated_at?: string };
        Update: { id?: string; owner_id?: string; series_id?: string; character_a_still_id?: string; character_b_still_id?: string; location?: string; wardrobe_mode?: string; custom_wardrobe?: string | null; expression_and_blocking?: string; compiled_prompt?: string; uploaded_still_id?: string | null; created_at?: string; updated_at?: string };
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
