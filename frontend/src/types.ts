export type Status = "pending" | "in_progress" | "completed";
export type Priority = "low" | "medium" | "high";
export type Role = "user" | "admin";

export interface Category {
  id: number;
  user_id: number;
  name: string;
}

export interface Task {
  id: number;
  title: string;
  description: string | null;
  status: Status;
  priority: Priority;
  due_date: string | null;
  created_at: string;
  category_id?: number | null;
  category_name?: string | null;
}

export type TaskInput = Pick<Task, "title" | "description" | "priority" | "due_date"> & {
  status?: Status;
  category_id?: number | null;
};

export interface AdminUser {
  id: number;
  name: string;
  email: string;
  role: Role;
  created_at: string;
  pending: number;
  in_progress: number;
  completed: number;
  total: number;
}

export interface CapturedTask {
  title: string;
  description: string | null;
  priority: Priority;
  due_date: string | null;
}

export interface AICaptureResponse {
  tasks: CapturedTask[];
}

export type CommandActionType =
  | "filter_tasks"
  | "reschedule_tasks"
  | "bulk_update_status"
  | "delete_tasks";

export interface CommandChangeDiff {
  task_id: number;
  title: string;
  field: string;
  before: string | null;
  after: string;
}

export interface AICommandPreviewResponse {
  summary: string;
  action_type: CommandActionType;
  affected_tasks: Task[];
  proposed_changes: {
    task_ids?: number[];
    new_due_date?: string;
    new_status?: string;
    filters?: Record<string, string | null>;
    changes?: CommandChangeDiff[];
  };
}

export interface AICommandExecuteResponse {
  updated_count: number;
  message: string;
  tasks: Task[];
}

export interface CategoryAssignmentSuggestion {
  task_id: number;
  task_title: string;
  current_category_name: string | null;
  suggested_category_name: string;
  is_new_category: boolean;
}

export interface DuplicateGroupSuggestion {
  keep_task_id: number;
  keep_task_title: string;
  remove_task_ids: number[];
  remove_task_titles: string[];
  merged_title: string;
  merged_description: string | null;
  reason: string;
}

export interface RescheduleItemSuggestion {
  task_id: number;
  task_title: string;
  current_due_date: string | null;
  suggested_due_date: string;
}

export interface OverloadConflictSuggestion {
  overloaded_date: string;
  task_count: number;
  suggestion_reason: string;
  reschedules: RescheduleItemSuggestion[];
}

export interface AIOrganizePreviewResponse {
  category_assignments: CategoryAssignmentSuggestion[];
  duplicates: DuplicateGroupSuggestion[];
  overload_conflicts: OverloadConflictSuggestion[];
}

export interface AIOrganizeApplyRequest {
  category_assignments: { task_id: number; suggested_category_name: string }[];
  duplicates: {
    keep_task_id: number;
    remove_task_ids: number[];
    merged_title: string;
    merged_description: string | null;
  }[];
  reschedules: { task_id: number; suggested_due_date: string }[];
}

export interface AIOrganizeApplyResponse {
  categorized_count: number;
  merged_duplicates_count: number;
  deleted_duplicates_count: number;
  rescheduled_count: number;
  created_categories: string[];
  message: string;
}
