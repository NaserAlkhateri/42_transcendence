from datetime import datetime

from pydantic import BaseModel

from app.models import MemberRole, UserRole, UserStatus
from app.schemas.auth import Email, FullName, UserOut


class AdminUserOut(UserOut):
    status: UserStatus
    updated_at: datetime


class UserPage(BaseModel):
    items: list[AdminUserOut]
    total: int
    page: int
    page_size: int


class AdminUserUpdate(BaseModel):
    """Platform-admin edit. Omitted fields stay unchanged; entity roles are changed per membership."""

    email: Email | None = None
    full_name: FullName | None = None
    role: UserRole | None = None
    status: UserStatus | None = None


class AdminUserCreate(BaseModel):
    """A platform admin creates a consumer or another platform admin. Entity staff are created from their
    organization (they need a membership), so entity roles are not offered here."""

    email: Email
    full_name: FullName
    role: UserRole = UserRole.CONSUMER


class AdminUserCreated(BaseModel):
    user: AdminUserOut
    temporary_password: str  # shown once; the user must replace it at first sign-in


class MembershipRoleUpdate(BaseModel):
    role: MemberRole


class PasswordReset(BaseModel):
    temporary_password: str  # shown once; the user must replace it at next sign-in
