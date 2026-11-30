import type {
  AICaptureResponse,
  AICommandExecuteResponse,
  AICommandPreviewResponse,
  AIOrganizeApplyRequest,
  AIOrganizeApplyResponse,
  AIOrganizePreviewResponse,
  AdminUser,
  Category,
  CommandActionType,
  Role,
  Status,
  Task,
  TaskInput,
} from "./types";

const BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");
const KEY = "taskly_token";
const UPDATE_METHOD = "PUT";

export const tokenStore = {
  get: () => localStorage.getItem(KEY),
  set: (t: string) => localStorage.setItem(KEY, t),
  clear: () => localStorage.removeItem(KEY),
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const STATUS_TO_API: Record<Status, string> = {
  pending: "Pending",
  in_progress: "InProgress",
  completed: "Completed",
};

export function normStatus(s: unknown): Status {
  const k = String(s ?? "")
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return k === "in_progress" || k === "completed" ? k : "pending";
}

export const normRole = (r: unknown): Role =>
  String(r ?? "").toLowerCase() === "admin" ? "admin" : "user";

const fromApiTask = (t: Record<string, unknown>): Task => ({
  id: Number(t.id),
  title: String(t.title ?? ""),
  description: t.description != null ? String(t.description) : null,
  status: normStatus(t.status),
  priority: ["low", "medium", "high"].includes(String(t.priority).toLowerCase())
    ? (String(t.priority).toLowerCase() as Task["priority"])
    : "medium",
  due_date: t.due_date != null ? String(t.due_date) : null,
  created_at: t.created_at != null ? String(t.created_at) : "",
  category_id: t.category_id != null ? Number(t.category_id) : null,
  category_name: t.category_name != null ? String(t.category_name) : null,
});

const toApiBody = (t: Partial<TaskInput>) => ({
  ...t,
  ...(t.status ? { status: STATUS_TO_API[t.status] } : {}),
});

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = tokenStore.get();
  const isFormData = init.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((init.headers as Record<string, string>) ?? {}),
  };

  const res = await fetch(BASE + path, { ...init, headers });
  if (res.status === 401 && token) {
    tokenStore.clear();
    window.dispatchEvent(new Event("auth:expired"));
  }
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      const d = data.detail;
      msg =
        typeof d === "string"
          ? d
          : Array.isArray(d)
            ? d.map((e: { msg?: string }) => e.msg).filter(Boolean).join(", ")
            : msg;
    } catch {
      msg = `Request failed (${res.status})`;
    }
    throw new ApiError(res.status, msg);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

type LoginResult = { access_token: string; name?: string; role?: string };

const jsonLogin = (path: string, email: string, password: string) =>
  req<LoginResult>(path, {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

export const api = {
  register: (name: string, email: string, password: string) =>
    req<unknown>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ name, email, password }),
    }),
  login: (email: string, password: string) => jsonLogin("/api/auth/login", email, password),
  adminLogin: (email: string, password: string) =>
    jsonLogin("/api/auth/admin/login", email, password),
  me: () => req<{ id: number; name: string; email: string; role: string }>("/api/auth/me"),

  listCategories: () => req<Category[]>("/api/tasks/categories"),

  listTasks: async (p: { status?: string; q?: string; sort?: string } = {}) => {
    const qs = new URLSearchParams();
    if (p.status) qs.set("status", STATUS_TO_API[p.status as Status] ?? p.status);
    if (p.q) qs.set("q", p.q);
    qs.set("sort", "desc");
    const rows = await req<Record<string, unknown>[]>(`/api/tasks?${qs}`);
    return rows.map(fromApiTask);
  },

  createTask: async (t: TaskInput) =>
    fromApiTask(
      await req<Record<string, unknown>>("/api/tasks", {
        method: "POST",
        body: JSON.stringify(toApiBody(t)),
      })
    ),

  createTasksBulk: async (tasks: TaskInput[]) => {
    const rows = await req<Record<string, unknown>[]>("/api/tasks/bulk", {
      method: "POST",
      body: JSON.stringify({ tasks: tasks.map(toApiBody) }),
    });
    return rows.map(fromApiTask);
  },

  updateTask: async (id: number, t: Partial<TaskInput>) =>
    fromApiTask(
      await req<Record<string, unknown>>(`/api/tasks/${id}`, {
        method: UPDATE_METHOD,
        body: JSON.stringify(toApiBody(t)),
      })
    ),

  deleteTask: (id: number) => req<void>(`/api/tasks/${id}`, { method: "DELETE" }),

  aiCapture: (payload: {
    file?: File | null;
    audio?: Blob | null;
    audioFilename?: string;
    text?: string;
  }) => {
    const formData = new FormData();
    if (payload.file) {
      formData.append("file", payload.file, payload.file.name);
    }
    if (payload.audio) {
      formData.append("audio", payload.audio, payload.audioFilename || "voice-note.webm");
    }
    if (payload.text && payload.text.trim()) {
      formData.append("text", payload.text.trim());
    }
    return req<AICaptureResponse>("/api/ai/capture", {
      method: "POST",
      body: formData,
    });
  },

  aiCommandPreview: async (command: string): Promise<AICommandPreviewResponse> => {
    const res = await req<
      Omit<AICommandPreviewResponse, "affected_tasks"> & {
        affected_tasks: Record<string, unknown>[];
      }
    >("/api/ai/command/preview", {
      method: "POST",
      body: JSON.stringify({ command }),
    });
    return {
      ...res,
      affected_tasks: res.affected_tasks.map(fromApiTask),
    };
  },

  aiCommandExecute: async (
    action_type: CommandActionType,
    proposed_changes: Record<string, unknown>
  ): Promise<AICommandExecuteResponse> => {
    const res = await req<
      Omit<AICommandExecuteResponse, "tasks"> & {
        tasks: Record<string, unknown>[];
      }
    >("/api/ai/command/execute", {
      method: "POST",
      body: JSON.stringify({ action_type, proposed_changes }),
    });
    return {
      ...res,
      tasks: res.tasks.map(fromApiTask),
    };
  },

  aiOrganizePreview: () =>
    req<AIOrganizePreviewResponse>("/api/ai/organize/preview", {
      method: "POST",
    }),

  aiOrganizeApply: (payload: AIOrganizeApplyRequest) =>
    req<AIOrganizeApplyResponse>("/api/ai/organize/apply", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  adminUsers: async (): Promise<AdminUser[]> => {
    const rows = await req<Record<string, unknown>[]>("/api/admin/users");
    return rows.map((u) => {
      const pending = Number(u.pending ?? 0);
      const in_progress = Number(u.in_progress ?? 0);
      const completed = Number(u.completed ?? 0);
      return {
        id: Number(u.id),
        name: String(u.name ?? ""),
        email: String(u.email ?? ""),
        role: normRole(u.role),
        created_at: u.created_at != null ? String(u.created_at) : "",
        pending,
        in_progress,
        completed,
        total: Number(u.total ?? pending + in_progress + completed),
      };
    });
  },

  adminUserTasks: async (userId: number, status?: string) => {
    const qs = status ? `?status=${STATUS_TO_API[status as Status] ?? status}` : "";
    const rows = await req<Record<string, unknown>[]>(`/api/admin/users/${userId}/tasks${qs}`);
    return rows.map(fromApiTask);
  },
};
