from datetime import date, datetime
from typing import Any, Literal, Optional

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)

TaskStatus = Literal["Pending", "InProgress", "Completed"]
TaskPriority = Literal["low", "medium", "high"]
CommandActionType = Literal[
    "filter_tasks",
    "reschedule_tasks",
    "bulk_update_status",
    "delete_tasks",
]


class CategoryResponse(BaseModel):
    id: int
    user_id: int
    name: str

    model_config = ConfigDict(from_attributes=True)


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: Optional[str] = None
    status: TaskStatus = "Pending"
    priority: TaskPriority = "medium"
    due_date: Optional[date] = None
    category_id: Optional[int] = None


class BulkTaskCreate(BaseModel):
    tasks: list[TaskCreate] = Field(min_length=1, max_length=50)


class TaskUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = None
    status: Optional[TaskStatus] = None
    priority: Optional[TaskPriority] = None
    due_date: Optional[date] = None
    category_id: Optional[int] = None


class TaskResponse(BaseModel):
    id: int
    user_id: int
    category_id: Optional[int] = None
    category_name: Optional[str] = None
    title: str
    description: Optional[str] = None
    status: str
    priority: str
    due_date: Optional[date] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @model_validator(mode="before")
    @classmethod
    def serialize_orm_task(cls, data: Any) -> Any:
        if hasattr(data, "id") and hasattr(data, "user_id") and hasattr(data, "status"):
            category = getattr(data, "category", None)
            status_val = data.status.value if hasattr(data.status, "value") else data.status
            priority_val = data.priority.value if hasattr(data.priority, "value") else data.priority
            return {
                "id": data.id,
                "user_id": data.user_id,
                "category_id": getattr(data, "category_id", None),
                "category_name": category.name if category is not None else None,
                "title": data.title,
                "description": data.description,
                "status": status_val,
                "priority": priority_val,
                "due_date": data.due_date,
                "created_at": data.created_at,
            }
        return data


class UserRegister(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8)

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must not exceed 72 bytes")
        return value


class UserResponse(BaseModel):
    id: int
    name: str
    email: EmailStr
    role: str

    model_config = ConfigDict(from_attributes=True)


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    name: str
    role: str


class CapturedTaskItem(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: Optional[str] = None
    priority: TaskPriority = "medium"
    due_date: Optional[date] = None


class AICaptureResponse(BaseModel):
    tasks: list[CapturedTaskItem]


class AICommandPreviewRequest(BaseModel):
    command: str = Field(min_length=2, max_length=500)


class AICommandPreviewResponse(BaseModel):
    summary: str
    action_type: CommandActionType
    affected_tasks: list[TaskResponse]
    proposed_changes: dict[str, Any]


class AICommandExecuteRequest(BaseModel):
    action_type: CommandActionType
    proposed_changes: dict[str, Any]


class AICommandExecuteResponse(BaseModel):
    updated_count: int
    message: str
    tasks: list[TaskResponse]


class CategoryAssignmentSuggestion(BaseModel):
    task_id: int
    task_title: str
    current_category_name: Optional[str] = None
    suggested_category_name: str = Field(min_length=1, max_length=100)
    is_new_category: bool


class DuplicateGroupSuggestion(BaseModel):
    keep_task_id: int
    keep_task_title: str
    remove_task_ids: list[int]
    remove_task_titles: list[str]
    merged_title: str = Field(min_length=1, max_length=255)
    merged_description: Optional[str] = None
    reason: str


class RescheduleItemSuggestion(BaseModel):
    task_id: int
    task_title: str
    current_due_date: Optional[date] = None
    suggested_due_date: date


class OverloadConflictSuggestion(BaseModel):
    overloaded_date: date
    task_count: int
    suggestion_reason: str
    reschedules: list[RescheduleItemSuggestion]


class AIOrganizePreviewResponse(BaseModel):
    category_assignments: list[CategoryAssignmentSuggestion]
    duplicates: list[DuplicateGroupSuggestion]
    overload_conflicts: list[OverloadConflictSuggestion]


class CategoryAssignmentApply(BaseModel):
    task_id: int
    suggested_category_name: str = Field(min_length=1, max_length=100)


class DuplicateMergeApply(BaseModel):
    keep_task_id: int
    remove_task_ids: list[int] = Field(min_length=1)
    merged_title: str = Field(min_length=1, max_length=255)
    merged_description: Optional[str] = None


class RescheduleApply(BaseModel):
    task_id: int
    suggested_due_date: date


class AIOrganizeApplyRequest(BaseModel):
    category_assignments: list[CategoryAssignmentApply] = Field(default_factory=list)
    duplicates: list[DuplicateMergeApply] = Field(default_factory=list)
    reschedules: list[RescheduleApply] = Field(default_factory=list)


class AIOrganizeApplyResponse(BaseModel):
    categorized_count: int
    merged_duplicates_count: int
    deleted_duplicates_count: int
    rescheduled_count: int
    created_categories: list[str]
    message: str
