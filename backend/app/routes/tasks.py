from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import get_current_user
from app.models import Category, Task, User
from app.schemas import (
    BulkTaskCreate,
    CategoryResponse,
    TaskCreate,
    TaskResponse,
    TaskUpdate,
)

router = APIRouter(prefix="/api/tasks", tags=["Tasks"])


@router.get("/categories", response_model=list[CategoryResponse])
def get_categories(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(Category)
        .filter(Category.user_id == current_user.id)
        .order_by(Category.name.asc())
        .all()
    )


@router.post("/bulk", response_model=list[TaskResponse], status_code=status.HTTP_201_CREATED)
def create_tasks_bulk(
    payload: BulkTaskCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    category_ids = {t.category_id for t in payload.tasks if t.category_id is not None}
    if category_ids:
        owned_cat_ids = {
            c.id
            for c in db.query(Category.id)
            .filter(Category.user_id == current_user.id, Category.id.in_(category_ids))
            .all()
        }
        if owned_cat_ids != category_ids:
            raise HTTPException(status_code=404, detail="Category not found")

    new_tasks = [Task(**item.model_dump(), user_id=current_user.id) for item in payload.tasks]
    db.add_all(new_tasks)
    db.commit()

    created_ids = [t.id for t in new_tasks]
    return (
        db.query(Task)
        .options(joinedload(Task.category))
        .filter(Task.user_id == current_user.id, Task.id.in_(created_ids))
        .order_by(Task.id.asc())
        .all()
    )


@router.post("", response_model=TaskResponse)
@router.post("/", response_model=TaskResponse)
def create_task(
    task: TaskCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if task.category_id is not None:
        category = (
            db.query(Category)
            .filter(Category.id == task.category_id, Category.user_id == current_user.id)
            .first()
        )
        if not category:
            raise HTTPException(status_code=404, detail="Category not found")

    new_task = Task(**task.model_dump(), user_id=current_user.id)
    db.add(new_task)
    db.commit()
    return (
        db.query(Task)
        .options(joinedload(Task.category))
        .filter(Task.id == new_task.id, Task.user_id == current_user.id)
        .first()
    )


@router.get("", response_model=list[TaskResponse])
@router.get("/", response_model=list[TaskResponse])
def get_tasks(
    status: Optional[Literal["Pending", "InProgress", "Completed"]] = None,
    q: Optional[str] = None,
    sort: Literal["asc", "desc"] = "desc",
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = (
        db.query(Task)
        .options(joinedload(Task.category))
        .filter(Task.user_id == current_user.id)
    )

    if status:
        query = query.filter(Task.status == status)

    if q:
        query = query.filter(Task.title.ilike(f"%{q}%"))

    if sort == "asc":
        query = query.order_by(Task.created_at.asc())
    else:
        query = query.order_by(Task.created_at.desc())

    return query.all()


@router.get("/{task_id}", response_model=TaskResponse)
def get_task(
    task_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = (
        db.query(Task)
        .options(joinedload(Task.category))
        .filter(Task.id == task_id, Task.user_id == current_user.id)
        .first()
    )

    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    return task


@router.put("/{task_id}", response_model=TaskResponse)
def update_task(
    task_id: int,
    task_data: TaskUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = (
        db.query(Task)
        .options(joinedload(Task.category))
        .filter(Task.id == task_id, Task.user_id == current_user.id)
        .first()
    )

    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    updates = task_data.model_dump(exclude_unset=True)

    if updates.get("category_id") is not None:
        category = (
            db.query(Category)
            .filter(Category.id == updates["category_id"], Category.user_id == current_user.id)
            .first()
        )
        if not category:
            raise HTTPException(status_code=404, detail="Category not found")

    for key, value in updates.items():
        setattr(task, key, value)

    db.commit()
    return (
        db.query(Task)
        .options(joinedload(Task.category))
        .filter(Task.id == task_id, Task.user_id == current_user.id)
        .first()
    )


@router.delete("/{task_id}")
def delete_task(
    task_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = (
        db.query(Task)
        .filter(Task.id == task_id, Task.user_id == current_user.id)
        .first()
    )

    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    db.delete(task)
    db.commit()

    return {"message": "Task deleted successfully"}
