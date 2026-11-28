from pydantic import BaseModel, ConfigDict, Field, field_validator
from typing import Optional, List
from datetime import datetime
from enum import Enum
import re

# --- Auth Schemas ---
class UserCreate(BaseModel):
    username: str = Field(..., min_length=3, max_length=50)
    email: Optional[str] = Field(default=None, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    gender: Optional[str] = "neutral"
    avatar_url: Optional[str] = Field(default=None, max_length=500)

    @field_validator("avatar_url")
    @classmethod
    def validate_avatar_url(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        val = v.strip()
        if not val:
            return None
        if not (val.startswith("https://api.dicebear.com/") or val.startswith("/uploads/")):
            raise ValueError("Avatar URL must be a DiceBear URL or uploaded image path")
        return val

    @field_validator("username")
    @classmethod
    def validate_username(cls, v: str) -> str:
        if not re.match(r"^[a-zA-Z0-9_]+$", v):
            raise ValueError("Username must contain only letters, numbers, and underscores")
        return v

    @field_validator("password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        if len(v.strip()) < 6:
            raise ValueError("Password must be at least 6 characters")
        return v

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        value = v.strip().lower()
        if not value:
            return None
        if len(value) > 255 or "@" not in value or "." not in value.split("@")[-1]:
            raise ValueError("Please enter a valid email address")
        return value

class UserResponse(BaseModel):
    id: int
    username: str
    gender: Optional[str]
    nickname: Optional[str] = None
    created_at: datetime
    oauth_provider: Optional[str] = None
    avatar_url: Optional[str] = None
    access_token: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    username: Optional[str] = None
# --------------------


class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    is_public: Optional[bool] = False


class ProjectResponse(BaseModel):
    id: int
    name: str
    owner_id: int
    is_public: bool = False

    model_config = ConfigDict(from_attributes=True)


class RoomCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    project_id: int
    is_private: Optional[bool] = False


class RoomResponse(BaseModel):
    id: int
    name: str
    project_id: int
    creator_id: Optional[int] = None
    is_private: bool = False

    model_config = ConfigDict(from_attributes=True)


class CodeLanguage(str, Enum):
    python = "python"
    javascript = "javascript"
    typescript = "typescript"
    java = "java"
    c = "c"
    cpp = "cpp"
    go = "go"
    rust = "rust"


class MessageCreate(BaseModel):
    room_id: int
    sender: str
    type: str  # "text" or "code"
    language: Optional[CodeLanguage] = None
    content: str = Field(..., max_length=20000)
    stdin: Optional[str] = None  # pre-filled stdin for input() calls
    reply_to_id: Optional[int] = None
    attachments: Optional[list["AttachmentUploadResponse"]] = []

class MessageEdit(BaseModel):
    content: str = Field(..., min_length=1, max_length=20000)

class MessageResponse(MessageCreate):
    id: int
    is_edited: bool = False
    is_deleted: bool = False
    timestamp: datetime
    
    # Optional nested structure for the replied-to message preview
    reply_to: Optional['MessageResponse'] = None
    attachments: list["MessageAttachmentResponse"] = []

    model_config = ConfigDict(from_attributes=True)

class AttachmentUploadResponse(BaseModel):
    file_name: str
    content_type: str
    file_size: int
    url: str


class MessageAttachmentResponse(AttachmentUploadResponse):
    id: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

# New Schema for Room Members
class RoomMemberResponse(BaseModel):
    user_id: int
    username: Optional[str] = None  # joined via relationship
    nickname: Optional[str] = None  # mapped in main.py
    gender: Optional[str] = None
    avatar_url: Optional[str] = None
    role: str
    status: str
    joined_at: datetime

    model_config = ConfigDict(from_attributes=True)

class CodeExecutionResponse(BaseModel):
    id: int
    message_id: int
    stdout: str | None
    stderr: str | None
    status: str
    runtime: str | None

    model_config = ConfigDict(from_attributes=True)


class ProjectMemberResponse(BaseModel):
    user_id: int
    username: Optional[str] = None
    nickname: Optional[str] = None
    gender: Optional[str] = None
    avatar_url: Optional[str] = None
    role: str
    status: str
    joined_at: datetime

    model_config = ConfigDict(from_attributes=True)

class InviteResponse(BaseModel):
    id: int
    inviter_id: int
    inviter_name: Optional[str] = None
    target_id: int
    target_name: Optional[str] = None
    target_type: str
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

class AccessRequestResponse(BaseModel):
    id: int
    user_id: int
    username: Optional[str] = None
    target_id: int
    target_name: Optional[str] = None
    target_type: str
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

class UserSearchResponse(BaseModel):
    id: int
    username: str
    nickname: Optional[str] = None
    gender: Optional[str] = None
    avatar_url: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


MessageResponse.model_rebuild()
