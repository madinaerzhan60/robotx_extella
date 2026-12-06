export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];
export type ProfilesRow = {
  id: string;
  display_name: string;
  robot_name: string;
  language: string;
  voice_enabled: boolean;
  text_size: string;
  high_contrast: boolean;
  reduced_motion: boolean;
  created_at: string;
};
type ProfilesInsert = Pick<ProfilesRow, "id"> & Partial<ProfilesRow>;
export type TasksRow = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  due_at: string | null;
  remind_at: string | null;
  priority: string;
  status: string;
  source: string;
  created_at: string;
  updated_at: string;
};
type TasksInsert = Pick<TasksRow, "user_id" | "title"> & Partial<TasksRow>;
export type ConversationsRow = {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  /** 0002_conversation_summary.sql: running summary of older messages. */
  summary?: string | null;
  /** How many of the oldest messages `summary` covers. */
  summary_upto?: number;
};
type ConversationsInsert = Pick<ConversationsRow, "user_id"> &
  Partial<ConversationsRow>;
export type MessagesRow = {
  id: string;
  conversation_id: string;
  user_id: string;
  role: string;
  content: string;
  language: string;
  emotion: string | null;
  created_at: string;
};
type MessagesInsert = Pick<
  MessagesRow,
  "conversation_id" | "user_id" | "role" | "content" | "language"
> &
  Partial<MessagesRow>;
export type MemoriesRow = {
  id: string;
  user_id: string;
  content: string;
  category: string | null;
  created_at: string;
  updated_at: string;
};
type MemoriesInsert = Pick<MemoriesRow, "user_id" | "content"> &
  Partial<MemoriesRow>;
export type PomodoroSessionsRow = {
  id: string;
  user_id: string;
  started_at: string;
  ended_at: string | null;
  duration_minutes: number;
  type: string;
  completed: boolean;
};
type PomodoroSessionsInsert = Pick<
  PomodoroSessionsRow,
  "user_id" | "duration_minutes" | "type"
> &
  Partial<PomodoroSessionsRow>;
export type RobotCommandsRow = {
  id: string;
  user_id: string;
  command: Json;
  status: string;
  reason: string | null;
  created_at: string;
};
type RobotCommandsInsert = Pick<
  RobotCommandsRow,
  "user_id" | "command" | "status"
> &
  Partial<RobotCommandsRow>;
export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfilesRow;
        Insert: ProfilesInsert;
        Update: Partial<ProfilesRow>;
        Relationships: [];
      };
      tasks: {
        Row: TasksRow;
        Insert: TasksInsert;
        Update: Partial<TasksRow>;
        Relationships: [];
      };
      conversations: {
        Row: ConversationsRow;
        Insert: ConversationsInsert;
        Update: Partial<ConversationsRow>;
        Relationships: [];
      };
      messages: {
        Row: MessagesRow;
        Insert: MessagesInsert;
        Update: Partial<MessagesRow>;
        Relationships: [];
      };
      memories: {
        Row: MemoriesRow;
        Insert: MemoriesInsert;
        Update: Partial<MemoriesRow>;
        Relationships: [];
      };
      pomodoro_sessions: {
        Row: PomodoroSessionsRow;
        Insert: PomodoroSessionsInsert;
        Update: Partial<PomodoroSessionsRow>;
        Relationships: [];
      };
      robot_commands: {
        Row: RobotCommandsRow;
        Insert: RobotCommandsInsert;
        Update: Partial<RobotCommandsRow>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
