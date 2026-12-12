export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      projects: {
        Row: { id: string; owner_id: string; title: string; language: string; aspect_ratio: string; status: string; settings: Json; created_at: string; updated_at: string };
        Insert: { id?: string; owner_id?: string; title: string; language?: string; aspect_ratio?: string; status?: string; settings?: Json; created_at?: string; updated_at?: string };
        Update: { title?: string; language?: string; aspect_ratio?: string; status?: string; settings?: Json; updated_at?: string };
        Relationships: [];
      };
      source_files: {
        Row: { id: string; owner_id: string; project_id: string; file_name: string; mime_type: string | null; size_bytes: number | null; storage_path: string; extraction_status: string; extracted_text: string | null; created_at: string };
        Insert: { id?: string; owner_id?: string; project_id: string; file_name: string; mime_type?: string | null; size_bytes?: number | null; storage_path: string; extraction_status?: string; extracted_text?: string | null; created_at?: string };
        Update: { file_name?: string; mime_type?: string | null; size_bytes?: number | null; storage_path?: string; extraction_status?: string; extracted_text?: string | null };
        Relationships: [];
      };
      scenes: {
        Row: { id: string; owner_id: string; project_id: string; position: number; title: string; script: string; duration_ms: number; layout: Json; created_at: string; updated_at: string };
        Insert: { id?: string; owner_id?: string; project_id: string; position?: number; title?: string; script?: string; duration_ms?: number; layout?: Json; created_at?: string; updated_at?: string };
        Update: { position?: number; title?: string; script?: string; duration_ms?: number; layout?: Json; updated_at?: string };
        Relationships: [];
      };
      assets: {
        Row: { id: string; owner_id: string; project_id: string; scene_id: string | null; kind: string; name: string; storage_path: string | null; metadata: Json; created_at: string };
        Insert: { id?: string; owner_id?: string; project_id: string; scene_id?: string | null; kind: string; name: string; storage_path?: string | null; metadata?: Json; created_at?: string };
        Update: { scene_id?: string | null; kind?: string; name?: string; storage_path?: string | null; metadata?: Json };
        Relationships: [];
      };
      render_jobs: {
        Row: { id: string; owner_id: string; project_id: string; job_type: string; status: string; progress: number; options: Json; output_path: string | null; error: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; owner_id?: string; project_id: string; job_type?: string; status?: string; progress?: number; options?: Json; output_path?: string | null; error?: string | null; created_at?: string; updated_at?: string };
        Update: { job_type?: string; status?: string; progress?: number; options?: Json; output_path?: string | null; error?: string | null; updated_at?: string };
        Relationships: [];
      };
      job_events: {
        Row: { id: string; owner_id: string; job_id: string; level: string; message: string; created_at: string };
        Insert: { id?: string; owner_id?: string; job_id: string; level?: string; message: string; created_at?: string };
        Update: { level?: string; message?: string };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
