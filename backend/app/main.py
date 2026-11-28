import os
import re
import time
import asyncio
import logging
from typing import Optional
from collections import defaultdict, deque
from threading import Lock
import uuid
import secrets
from datetime import timedelta
from pathlib import Path
from urllib.parse import urlparse, urlencode
from fastapi import FastAPI, Depends, WebSocket, WebSocketDisconnect, HTTPException, status, UploadFile, File, Request, BackgroundTasks
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
import httpx
from sqlalchemy.orm import Session, joinedload, selectinload
from sqlalchemy import or_, func, text
from sqlalchemy.exc import IntegrityError
from pydantic import BaseModel
from app.database import Base, engine, SessionLocal
from app import models, schemas, auth
from app.mailer import send_welcome_email_safe
from app.executor import SUPPORTED_LANGUAGES, execute_code
from app.websocket import manager
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from app.models import CodeExecution
from jose import JWTError, jwt

from fastapi.encoders import jsonable_encoder


def env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def parse_origin_list(value: str | None) -> list[str]:
    if not value:
        return []
    return [origin.strip().rstrip("/") for origin in value.split(",") if origin.strip()]


ENABLE_DOCS = env_bool("ENABLE_DOCS", False)
app = FastAPI(
    docs_url="/docs" if ENABLE_DOCS else None,
    redoc_url="/redoc" if ENABLE_DOCS else None,
    openapi_url="/openapi.json" if ENABLE_DOCS else None,
)

UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", "uploads")).resolve()
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
MAX_UPLOAD_SIZE = 15 * 1024 * 1024  # 15 MB
MAX_USER_STORAGE_BYTES = int(os.getenv("MAX_USER_STORAGE_BYTES", str(250 * 1024 * 1024)))
MAX_ATTACHMENTS_PER_MESSAGE = int(os.getenv("MAX_ATTACHMENTS_PER_MESSAGE", "10"))
MAX_ATTACHMENT_FILE_NAME_LEN = 255
ALLOWED_UPLOAD_PREFIXES = ("image/", "audio/")
ALLOWED_DOC_TYPES = {
    "application/pdf",
    "text/plain",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}

RATE_LIMIT_WINDOW_SECONDS = int(os.getenv("RATE_LIMIT_WINDOW_SECONDS", "60"))
RATE_LIMIT_DEFAULT_MAX = int(os.getenv("RATE_LIMIT_DEFAULT_MAX", "240"))
RATE_LIMIT_AUTH_MAX = int(os.getenv("RATE_LIMIT_AUTH_MAX", "15"))
RATE_LIMIT_UPLOAD_MAX = int(os.getenv("RATE_LIMIT_UPLOAD_MAX", "30"))
RATE_LIMIT_MESSAGE_MAX = int(os.getenv("RATE_LIMIT_MESSAGE_MAX", "120"))

_rate_state: dict[str, deque[float]] = defaultdict(deque)
_rate_lock = Lock()

# ── CORS — must be before any route definitions ──────────────────────────
frontend_url = os.getenv("FRONTEND_URL", "").strip().rstrip("/")
extra_frontend_origins = parse_origin_list(os.getenv("FRONTEND_ORIGINS"))
allowed_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost",
    "http://localhost:80",
    "http://127.0.0.1:8000",
]

def add_origin(origin: str):
    origin = origin.strip().rstrip("/")
    if not origin:
        return
    allowed_origins.append(origin)
    # Also allow the sibling scheme variant to reduce deployment friction.
    if origin.startswith("http://"):
        allowed_origins.append(origin.replace("http://", "https://", 1))
    elif origin.startswith("https://"):
        allowed_origins.append(origin.replace("https://", "http://", 1))


if frontend_url:
    add_origin(frontend_url)
for origin in extra_frontend_origins:
    add_origin(origin)

# Preserve order while removing duplicates.
allowed_origins = list(dict.fromkeys(allowed_origins))

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").strip()
    if forwarded:
        return forwarded.split(",")[0].strip() or "unknown"
    return request.client.host if request.client else "unknown"


def rate_limit_bucket(request: Request) -> tuple[str, int]:
    path = request.url.path
    if path == "/token":
        return ("auth", RATE_LIMIT_AUTH_MAX)
    if path == "/register":
        return ("register", RATE_LIMIT_AUTH_MAX)
    if path == "/uploads":
        return ("upload", RATE_LIMIT_UPLOAD_MAX)
    if path == "/messages" and request.method.upper() == "POST":
        return ("messages", RATE_LIMIT_MESSAGE_MAX)
    if path.startswith("/docs") or path.startswith("/openapi") or path.startswith("/redoc"):
        return ("docs", RATE_LIMIT_DEFAULT_MAX)
    return ("default", RATE_LIMIT_DEFAULT_MAX)


@app.middleware("http")
async def apply_rate_limit(request: Request, call_next):
    bucket, max_requests = rate_limit_bucket(request)
    if max_requests <= 0:
        return await call_next(request)

    now = time.time()
    window_start = now - RATE_LIMIT_WINDOW_SECONDS
    client_ip = get_client_ip(request)
    key = f"{bucket}:{client_ip}"

    with _rate_lock:
        q = _rate_state[key]
        while q and q[0] < window_start:
            q.popleft()
        if len(q) >= max_requests:
            retry_after = max(1, int(RATE_LIMIT_WINDOW_SECONDS - (now - q[0])))
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Try again shortly."},
                headers={"Retry-After": str(retry_after)},
            )
        q.append(now)

        # Periodically prune empty rate-limit buckets to prevent memory leak
        if len(_rate_state) > 500:
            empty_keys = [k for k, v in _rate_state.items() if not v]
            for k in empty_keys:
                del _rate_state[k]

    return await call_next(request)


app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

# AUTH CONFIG
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="token")

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

async def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, auth.SECRET_KEY, algorithms=[auth.ALGORITHM])
        username: str = payload.get("sub")
        if username is None:
            raise credentials_exception
        token_data = schemas.TokenData(username=username)
    except JWTError:
        raise credentials_exception
        
    user = db.query(models.User).filter(models.User.username == token_data.username).first()
    if user is None:
        raise credentials_exception
    return user


def get_joined_project_membership(db: Session, project_id: int, user_id: int):
    return db.query(models.ProjectMember).filter(
        models.ProjectMember.project_id == project_id,
        models.ProjectMember.user_id == user_id,
        models.ProjectMember.status == "joined",
    ).first()


def get_joined_room_membership(db: Session, room_id: int, user_id: int):
    return db.query(models.RoomMember).filter(
        models.RoomMember.room_id == room_id,
        models.RoomMember.user_id == user_id,
        models.RoomMember.status == "joined",
    ).first()


def require_project_membership(db: Session, project_id: int, user_id: int):
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    membership = get_joined_project_membership(db, project_id, user_id)
    if not membership:
        raise HTTPException(status_code=403, detail="Not a member of this project")
    return membership


def require_room_membership(db: Session, room_id: int, user_id: int):
    room = db.query(models.Room).filter(models.Room.id == room_id).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    membership = get_joined_room_membership(db, room_id, user_id)
    if not membership:
        raise HTTPException(status_code=403, detail="Not a member of this room")
    return membership


def require_room_access(db: Session, room_id: int, user_id: int):
    room = db.query(models.Room).filter(models.Room.id == room_id).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")

    require_project_membership(db, room.project_id, user_id)
    if room.is_private:
        require_room_membership(db, room_id, user_id)
    return room


def get_user_accessible_rooms_for_project(db: Session, project_id: int, user_id: int):
    """
    Public rooms are accessible to all joined project members.
    Private rooms are accessible only to joined room members.
    """
    return db.query(models.Room).filter(
        models.Room.project_id == project_id,
        or_(
            models.Room.is_private == False,
            models.Room.members.any(
                (models.RoomMember.user_id == user_id) &
                (models.RoomMember.status == "joined")
            )
        )
    ).all()


BLOCKED_UPLOAD_TYPES = {"image/svg+xml", "text/html", "application/xhtml+xml"}


def validate_upload_type(content_type: str):
    if not content_type:
        raise HTTPException(status_code=400, detail="Unable to detect file type")
    normalized = content_type.split(";")[0].strip().lower()
    if normalized in BLOCKED_UPLOAD_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported file type: {normalized}")
    if normalized.startswith(ALLOWED_UPLOAD_PREFIXES):
        return
    if normalized in ALLOWED_DOC_TYPES:
        return
    raise HTTPException(status_code=400, detail=f"Unsupported file type: {normalized}")


def normalize_uploaded_file_url(url: str) -> tuple[str, Path]:
    parsed = urlparse(url)
    raw_path = parsed.path or url
    if not raw_path.startswith("/uploads/"):
        raise HTTPException(status_code=400, detail="Invalid attachment URL")
    filename = Path(raw_path).name
    if not filename:
        raise HTTPException(status_code=400, detail="Invalid attachment URL")
    stored_path = (UPLOAD_DIR / filename).resolve()
    if stored_path.parent != UPLOAD_DIR or not stored_path.exists():
        raise HTTPException(status_code=400, detail="Attachment file not found")
    return f"/uploads/{filename}", stored_path


def get_user_total_attachment_bytes(db: Session, username: str) -> int:
    total = (
        db.query(func.coalesce(func.sum(models.MessageAttachment.file_size), 0))
        .join(models.Message, models.Message.id == models.MessageAttachment.message_id)
        .filter(models.Message.sender == username)
        .scalar()
    )
    return int(total or 0)


def persist_message_attachments(db: Session, message_id: int, attachments: list[dict] | None):
    if not attachments:
        return
    for att in attachments[:MAX_ATTACHMENTS_PER_MESSAGE]:
        url = att.get("url")
        content_type = att.get("content_type")
        if not url or not content_type:
            continue
        normalized_url, stored_path = normalize_uploaded_file_url(str(url))
        normalized_type = str(content_type).lower()
        validate_upload_type(normalized_type)
        file_size = stored_path.stat().st_size
        if file_size <= 0 or file_size > MAX_UPLOAD_SIZE:
            continue
        db.add(models.MessageAttachment(
            message_id=message_id,
            file_name=str(att.get("file_name", "attachment"))[:MAX_ATTACHMENT_FILE_NAME_LEN],
            content_type=normalized_type,
            file_size=file_size,
            url=normalized_url,
        ))


def delete_attachment_file(url: str):
    try:
        file_path = (UPLOAD_DIR / Path(url).name).resolve()
        if file_path.parent == UPLOAD_DIR and file_path.exists():
            file_path.unlink()
    except Exception:
        pass


def cleanup_attachments_for_room(db: Session, room_id: int):
    attachments = (
        db.query(models.MessageAttachment)
        .join(models.Message, models.Message.id == models.MessageAttachment.message_id)
        .filter(models.Message.room_id == room_id)
        .all()
    )
    for attachment in attachments:
        delete_attachment_file(attachment.url)


def cleanup_attachments_for_project(db: Session, project_id: int):
    attachments = (
        db.query(models.MessageAttachment)
        .join(models.Message, models.Message.id == models.MessageAttachment.message_id)
        .join(models.Room, models.Room.id == models.Message.room_id)
        .filter(models.Room.project_id == project_id)
        .all()
    )
    for attachment in attachments:
        delete_attachment_file(attachment.url)


# -------- AUTH ROUTES --------

@app.post("/register", response_model=schemas.UserResponse)
def register(
    user: schemas.UserCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    from app.nicknames import generate_nickname
    db_user = db.query(models.User).filter(models.User.username == user.username).first()
    if db_user:
        raise HTTPException(status_code=400, detail="Username already registered")
    if user.email:
        existing_email = db.query(models.User).filter(models.User.email == user.email).first()
        if existing_email:
            raise HTTPException(status_code=400, detail="Email already registered")
    
    hashed_password = auth.get_password_hash(user.password)
    new_user = models.User(
        username=user.username,
        email=user.email,
        hashed_password=hashed_password,
        gender=user.gender,
        avatar_url=user.avatar_url,
        nickname=generate_nickname(),
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    if new_user.email:
        background_tasks.add_task(send_welcome_email_safe, new_user.email, new_user.username)
    return new_user


@app.post("/token", response_model=schemas.Token)
def login_for_access_token(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.username == form_data.username).first()
    if not user or not auth.verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    access_token = auth.create_access_token(data={"sub": user.username})
    return {"access_token": access_token, "token_type": "bearer"}

@app.get("/users/me", response_model=schemas.UserResponse)
def read_users_me(current_user: models.User = Depends(get_current_user)):
    return current_user


class NicknameUpdate(BaseModel):
    nickname: Optional[str] = None
    avatar_url: Optional[str] = None
    gender: Optional[str] = None
    username: Optional[str] = None


ALLOWED_AVATAR_PREFIXES = (
    "https://api.dicebear.com/",
    "https://avatars.githubusercontent.com/",
    "https://lh3.googleusercontent.com/",
    "/uploads/",
)


@app.patch("/users/me", response_model=schemas.UserResponse)
def update_nickname(
    body: NicknameUpdate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    new_token = None
    if body.username is not None:
        clean_username = body.username.strip()
        if len(clean_username) < 3 or len(clean_username) > 50 or not re.match(r"^[a-zA-Z0-9_]+$", clean_username):
            raise HTTPException(status_code=400, detail="Username must be 3-50 characters (letters, numbers, underscores)")
        if clean_username != current_user.username:
            conflict = db.query(models.User.id).filter(
                models.User.username == clean_username,
                models.User.id != current_user.id,
            ).first()
            if conflict:
                raise HTTPException(status_code=400, detail="Username already taken")
            old_username = current_user.username
            current_user.username = clean_username
            db.query(models.Message).filter(models.Message.sender == old_username).update({"sender": clean_username})
            new_token = auth.create_access_token(data={"sub": clean_username})

    if body.nickname is not None:
        current_user.nickname = body.nickname.strip()[:60] or None
    if body.gender is not None and body.gender in {"neutral", "male", "female"}:
        current_user.gender = body.gender
    if body.avatar_url is not None:
        val = body.avatar_url.strip()[:500]
        if val and not any(val.startswith(prefix) for prefix in ALLOWED_AVATAR_PREFIXES):
            raise HTTPException(status_code=400, detail="Invalid avatar URL")
        current_user.avatar_url = val or None

    db.commit()
    db.refresh(current_user)
    response = schemas.UserResponse.model_validate(current_user)
    response.access_token = new_token
    return response


# -------- OAUTH ROUTES --------

# OAuth config from environment
GITHUB_CLIENT_ID = os.getenv("GITHUB_CLIENT_ID", "").strip()
GITHUB_CLIENT_SECRET = os.getenv("GITHUB_CLIENT_SECRET", "").strip()
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "").strip()
GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "").strip()


def _resolve_oauth_redirect_uri(redirect_origin: Optional[str] = None) -> str:
    """Resolve and allowlist the frontend OAuth callback URL."""
    candidate = (redirect_origin or "").strip().rstrip("/")
    if candidate and candidate in allowed_origins:
        return f"{candidate}/oauth/callback"
    if frontend_url:
        return f"{frontend_url}/oauth/callback"
    if extra_frontend_origins:
        return f"{extra_frontend_origins[0]}/oauth/callback"
    return "http://localhost:5173/oauth/callback"


def _create_oauth_state(provider: str, redirect_uri: str) -> str:
    """Create a signed, expiring OAuth state token bound to provider and redirect_uri."""
    return auth.create_access_token(
        data={
            "purpose": "oauth_state",
            "provider": provider,
            "redirect_uri": redirect_uri,
            "nonce": secrets.token_urlsafe(16),
        },
        expires_delta=timedelta(minutes=10),
    )


def _validate_oauth_state(state: str, provider: str) -> str:
    try:
        payload = jwt.decode(state, auth.SECRET_KEY, algorithms=[auth.ALGORITHM])
    except JWTError as exc:
        raise HTTPException(status_code=400, detail="Invalid or expired OAuth state") from exc

    if payload.get("purpose") != "oauth_state" or payload.get("provider") != provider:
        raise HTTPException(status_code=400, detail="Invalid or expired OAuth state")

    return payload.get("redirect_uri") or _resolve_oauth_redirect_uri()


@app.get("/oauth/github")
def oauth_github_redirect(redirect_origin: Optional[str] = None):
    """Redirect user to GitHub OAuth authorization page."""
    if not GITHUB_CLIENT_ID:
        raise HTTPException(400, "GitHub OAuth is not configured")
    redirect_uri = _resolve_oauth_redirect_uri(redirect_origin)
    state = _create_oauth_state("github", redirect_uri)
    params = urlencode({
        "client_id": GITHUB_CLIENT_ID,
        "scope": "read:user user:email",
        "state": state,
        "redirect_uri": redirect_uri,
    })
    return RedirectResponse(f"https://github.com/login/oauth/authorize?{params}")


@app.post("/oauth/github/callback")
async def oauth_github_callback(
    body: dict,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Exchange GitHub code for token, create/login user, return JWT."""
    if not GITHUB_CLIENT_ID or not GITHUB_CLIENT_SECRET:
        raise HTTPException(400, "GitHub OAuth is not configured")
    code = body.get("code", "").strip()
    state = body.get("state", "").strip()
    if not code:
        raise HTTPException(400, "Missing authorization code")
    redirect_uri = _validate_oauth_state(state, "github")

    # Exchange code for access token
    async with httpx.AsyncClient(timeout=10.0) as client:
        token_resp = await client.post(
            "https://github.com/login/oauth/access_token",
            json={
                "client_id": GITHUB_CLIENT_ID,
                "client_secret": GITHUB_CLIENT_SECRET,
                "code": code,
                "redirect_uri": redirect_uri,
            },
            headers={"Accept": "application/json"},
        )
        token_data = token_resp.json()
        access_token = token_data.get("access_token")
        if not access_token:
            err_msg = token_data.get("error_description") or token_data.get("error") or "unknown error"
            raise HTTPException(400, f"GitHub OAuth failed: {err_msg}")

        # Get user info
        user_resp = await client.get(
            "https://api.github.com/user",
            headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
        )
        gh_user = user_resp.json()
        gh_id = str(gh_user.get("id", ""))
        gh_login = gh_user.get("login", "")
        gh_avatar = gh_user.get("avatar_url", "")

        # Get primary email
        email_resp = await client.get(
            "https://api.github.com/user/emails",
            headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
        )
        emails = email_resp.json()
        primary_email = next((e["email"] for e in emails if e.get("primary")), None) if isinstance(emails, list) else None

    return _oauth_upsert_user(db, background_tasks=background_tasks, provider="github", oauth_id=gh_id,
                              username_hint=gh_login, avatar_url=gh_avatar, email=primary_email)


@app.get("/oauth/google")
def oauth_google_redirect(redirect_origin: Optional[str] = None):
    """Redirect user to Google OAuth authorization page."""
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(400, "Google OAuth is not configured")
    redirect_uri = _resolve_oauth_redirect_uri(redirect_origin)
    state = _create_oauth_state("google", redirect_uri)
    params = urlencode({
        "client_id": GOOGLE_CLIENT_ID,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "access_type": "offline",
        "prompt": "select_account",
    })
    return RedirectResponse(f"https://accounts.google.com/o/oauth2/v2/auth?{params}")


@app.post("/oauth/google/callback")
async def oauth_google_callback(
    body: dict,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Exchange Google code for token, create/login user, return JWT."""
    if not GOOGLE_CLIENT_ID or not GOOGLE_CLIENT_SECRET:
        raise HTTPException(400, "Google OAuth is not configured")
    code = body.get("code", "").strip()
    state = body.get("state", "").strip()
    if not code:
        raise HTTPException(400, "Missing authorization code")
    redirect_uri = _validate_oauth_state(state, "google")

    async with httpx.AsyncClient(timeout=10.0) as client:
        # Exchange code for tokens
        token_resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "code": code,
                "grant_type": "authorization_code",
                "redirect_uri": redirect_uri,
            },
        )
        token_data = token_resp.json()
        access_token = token_data.get("access_token")
        if not access_token:
            err_msg = token_data.get("error_description") or token_data.get("error") or "unknown error"
            raise HTTPException(400, f"Google OAuth failed: {err_msg}")

        # Get user info
        user_resp = await client.get(
            "https://www.googleapis.com/oauth2/v2/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        g_user = user_resp.json()
        g_id = str(g_user.get("id", ""))
        g_name = g_user.get("name", "").replace(" ", "_")[:50] or g_user.get("email", "").split("@")[0][:50]
        g_avatar = g_user.get("picture", "")
        g_email = g_user.get("email", "")

    return _oauth_upsert_user(db, background_tasks=background_tasks, provider="google", oauth_id=g_id,
                              username_hint=g_name, avatar_url=g_avatar, email=g_email)


def _oauth_upsert_user(db: Session, *, background_tasks: BackgroundTasks, provider: str, oauth_id: str,
                       username_hint: str, avatar_url: str, email: str | None):
    """Find or create a user from OAuth, return JWT."""
    from app.nicknames import generate_nickname

    # 1. Try to find by oauth_provider + oauth_id
    user = db.query(models.User).filter(
        models.User.oauth_provider == provider,
        models.User.oauth_id == oauth_id,
    ).first()

    if user:
        # Update provider avatar only if user hasn't picked a custom/DiceBear avatar
        changed = False
        is_custom_avatar = bool(user.avatar_url) and (
            user.avatar_url.startswith("/uploads/")
            or user.avatar_url.startswith("https://api.dicebear.com/")
        )
        if avatar_url and not is_custom_avatar and user.avatar_url != avatar_url:
            user.avatar_url = avatar_url
            changed = True
        normalized_email = email.strip().lower() if email else None
        if normalized_email and user.email != normalized_email:
            email_owner = db.query(models.User).filter(
                models.User.email == normalized_email,
                models.User.id != user.id,
            ).first()
            if not email_owner:
                user.email = normalized_email
                changed = True
        if changed:
            db.commit()
        access_token = auth.create_access_token(data={"sub": user.username})
        return {"access_token": access_token, "token_type": "bearer", "is_new": False}

    # 2. Create new user — ensure unique username
    base_username = username_hint[:45] or "user"
    username = base_username
    suffix = 0
    while db.query(models.User).filter(models.User.username == username).first():
        suffix += 1
        username = f"{base_username}_{suffix}"

    normalized_email = email.strip().lower() if email else None
    if normalized_email:
        existing_email_owner = db.query(models.User.id).filter(
            models.User.email == normalized_email
        ).first()
        if existing_email_owner:
            normalized_email = None

    new_user = models.User(
        username=username,
        email=normalized_email,
        hashed_password=None,
        gender="neutral",
        nickname=generate_nickname(),
        oauth_provider=provider,
        oauth_id=oauth_id,
        avatar_url=avatar_url,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    if new_user.email:
        background_tasks.add_task(send_welcome_email_safe, new_user.email, new_user.username)

    access_token = auth.create_access_token(data={"sub": new_user.username})
    return {"access_token": access_token, "token_type": "bearer", "is_new": True}


# -------------------- ROOM ROUTES --------------------

@app.get("/projects/public", response_model=list[schemas.ProjectResponse])
def get_discoverable_projects(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    # Fetch only public projects (not all projects — that would leak private ones)
    public_projects = db.query(models.Project).filter(
        models.Project.is_public == True
    ).all()
    
    # Filter out projects the user is already a member of
    user_memberships = db.query(models.ProjectMember.project_id).filter(
        models.ProjectMember.user_id == current_user.id,
        models.ProjectMember.status == "joined"
    ).all()
    user_project_ids = {m[0] for m in user_memberships}
    
    available_projects = [p for p in public_projects if p.id not in user_project_ids]
    return available_projects

@app.post("/projects/{project_id}/join")
def join_public_project(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    if not project.is_public:
        raise HTTPException(status_code=403, detail="Project is not public. Please request access.")

    existing_mem = db.query(models.ProjectMember).filter(
        models.ProjectMember.project_id == project_id,
        models.ProjectMember.user_id == current_user.id
    ).first()
    
    if existing_mem:
        if existing_mem.status == "joined":
            raise HTTPException(status_code=400, detail="Already a member")
        else:
            existing_mem.status = "joined"
            existing_mem.role = "member"
    else:
        new_mem = models.ProjectMember(
            user_id=current_user.id,
            project_id=project_id,
            role="member",
            status="joined"
        )
        db.add(new_mem)
        
    db.commit()
    return {"status": "joined", "project_id": project_id}

# NOTE: Table creation is managed by Alembic migrations (see entrypoint.sh).
# Do NOT use Base.metadata.create_all() here — it conflicts with migration history.




@app.get("/")
def root():
    return {"status": "DevChat backend running"}


@app.get("/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        return {"status": "healthy", "database": "connected"}
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Database unavailable") from exc


# -------- UPLOADS --------

@app.post("/uploads", response_model=schemas.AttachmentUploadResponse)
async def upload_attachment(
    file: UploadFile = File(...),
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Keep explicit auth dependency to block anonymous uploads.
    _ = current_user

    content_type = (file.content_type or "").lower()
    validate_upload_type(content_type)

    payload = await file.read(MAX_UPLOAD_SIZE + 1)
    if len(payload) > MAX_UPLOAD_SIZE:
        raise HTTPException(status_code=413, detail="File too large (max 15 MB)")
    if len(payload) <= 0:
        raise HTTPException(status_code=400, detail="Empty files are not allowed")

    used_bytes = get_user_total_attachment_bytes(db, current_user.username)
    if used_bytes + len(payload) > MAX_USER_STORAGE_BYTES:
        max_mb = round(MAX_USER_STORAGE_BYTES / (1024 * 1024), 1)
        raise HTTPException(status_code=413, detail=f"Storage quota exceeded (max {max_mb} MB per user)")

    original_name = file.filename or "attachment.bin"
    suffix = Path(original_name).suffix
    safe_suffix = suffix[:16] if suffix else ""
    stored_name = f"{uuid.uuid4().hex}{safe_suffix}"
    stored_path = UPLOAD_DIR / stored_name
    stored_path.write_bytes(payload)

    return {
        "file_name": original_name,
        "content_type": content_type,
        "file_size": len(payload),
        "url": f"/uploads/{stored_name}",
    }


# -------- USERS --------

@app.get("/users/search", response_model=list[schemas.UserSearchResponse])
def search_users(q: str, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    if not q or len(q) < 2:
        return []
    
    # Escape SQL LIKE wildcards to prevent wildcard injection
    safe_q = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    users = db.query(models.User).filter(
        or_(
            models.User.username.ilike(f"%{safe_q}%", escape="\\"),
            models.User.nickname.ilike(f"%{safe_q}%", escape="\\")
        )
    ).limit(20).all()
    return users


# -------- PROJECTS --------

@app.post("/projects", response_model=schemas.ProjectResponse)
def create_project(
    project: schemas.ProjectCreate, 
    db: Session = Depends(get_db), 
    current_user: models.User = Depends(get_current_user)
):
    db_project = models.Project(
        name=project.name,
        owner_id=current_user.id,
        is_public=project.is_public
    )
    db.add(db_project)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Project name already exists")
    db.refresh(db_project)

    # Add creator as admin member
    member = models.ProjectMember(
        user_id=current_user.id,
        project_id=db_project.id,
        role="admin",
        status="joined"
    )
    db.add(member)
    db.commit()

    return db_project


@app.get("/projects")
def list_projects(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    # Only return projects where the user is a member
    return db.query(models.Project).join(models.ProjectMember).filter(
        models.ProjectMember.user_id == current_user.id,
        models.ProjectMember.status == "joined"
    ).all()


# -------- ROOMS --------

@app.post("/rooms", response_model=schemas.RoomResponse)
def create_room(room: schemas.RoomCreate, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    project = db.query(models.Project).filter(models.Project.id == room.project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    pm = get_joined_project_membership(db, room.project_id, current_user.id)
    if project.owner_id != current_user.id and (not pm or pm.role != "admin"):
        raise HTTPException(status_code=403, detail="Only project admins can create rooms")

    db_room = models.Room(
        name=room.name,
        project_id=room.project_id,
        creator_id=current_user.id,
        is_private=room.is_private
    )
    db.add(db_room)
    db.commit()
    db.refresh(db_room)

    # Add creator as admin member
    member = models.RoomMember(
        user_id=current_user.id,
        room_id=db_room.id,
        role="admin",
        status="joined"
    )
    db.add(member)
    db.commit()
    
    return db_room


@app.get("/rooms/{project_id}", response_model=list[schemas.RoomResponse])
def list_rooms(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    require_project_membership(db, project_id, current_user.id)
    return get_user_accessible_rooms_for_project(db, project_id, current_user.id)


@app.get("/rooms/{project_id}/unread")
def get_unread_counts(
    project_id: int, 
    db: Session = Depends(get_db), 
    current_user: models.User = Depends(get_current_user)
):
    """Return unread message counts per room for a given project."""
    from datetime import datetime, timezone

    project_membership = require_project_membership(db, project_id, current_user.id)
    joined_at = project_membership.joined_at or datetime(2000, 1, 1, tzinfo=timezone.utc)
    accessible_rooms = get_user_accessible_rooms_for_project(db, project_id, current_user.id)
    if not accessible_rooms:
        return {}

    room_ids = [r.id for r in accessible_rooms]
    room_memberships = {
        rm.room_id: rm
        for rm in db.query(models.RoomMember).filter(
            models.RoomMember.room_id.in_(room_ids),
            models.RoomMember.user_id == current_user.id,
            models.RoomMember.status == "joined",
        ).all()
    }

    last_read_map = {
        rid: (room_memberships[rid].last_read_at if rid in room_memberships and room_memberships[rid].last_read_at else joined_at)
        for rid in room_ids
    }
    min_last_read = min(last_read_map.values())

    rows = (
        db.query(models.Message.room_id, models.Message.timestamp)
        .filter(
            models.Message.room_id.in_(room_ids),
            models.Message.timestamp > min_last_read,
            models.Message.sender != current_user.username,
            models.Message.is_deleted == False,
        )
        .all()
    )

    result = {}
    for rid, ts in rows:
        if ts > last_read_map[rid]:
            key = str(rid)
            result[key] = result.get(key, 0) + 1
    return result


@app.get("/users/me/unread")
def get_all_unread_counts(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    """Return total unread message counts across all rooms for the user."""
    from datetime import datetime, timezone
    
    project_memberships = db.query(models.ProjectMember).filter(
        models.ProjectMember.user_id == current_user.id,
        models.ProjectMember.status == "joined"
    ).all()
    if not project_memberships:
        return {"rooms": {}, "projects": {}}

    pm_joined = {
        pm.project_id: (pm.joined_at or datetime(2000, 1, 1, tzinfo=timezone.utc))
        for pm in project_memberships
    }
    project_ids = list(pm_joined.keys())

    accessible_rooms = db.query(models.Room).filter(
        models.Room.project_id.in_(project_ids),
        or_(
            models.Room.is_private == False,
            models.Room.members.any(
                (models.RoomMember.user_id == current_user.id) &
                (models.RoomMember.status == "joined")
            )
        )
    ).all()
    if not accessible_rooms:
        return {"rooms": {}, "projects": {}}

    room_to_project = {r.id: r.project_id for r in accessible_rooms}
    room_ids = list(room_to_project.keys())
    room_memberships = {
        rm.room_id: rm
        for rm in db.query(models.RoomMember).filter(
            models.RoomMember.room_id.in_(room_ids),
            models.RoomMember.user_id == current_user.id,
            models.RoomMember.status == "joined",
        ).all()
    }

    last_read_map = {
        rid: (
            room_memberships[rid].last_read_at
            if rid in room_memberships and room_memberships[rid].last_read_at
            else pm_joined[room_to_project[rid]]
        )
        for rid in room_ids
    }
    min_last_read = min(last_read_map.values())

    rows = (
        db.query(models.Message.room_id, models.Message.timestamp)
        .filter(
            models.Message.room_id.in_(room_ids),
            models.Message.timestamp > min_last_read,
            models.Message.sender != current_user.username,
            models.Message.is_deleted == False,
        )
        .all()
    )

    result = {"rooms": {}, "projects": {}}
    for rid, ts in rows:
        if ts > last_read_map[rid]:
            rkey = str(rid)
            pkey = str(room_to_project[rid])
            result["rooms"][rkey] = result["rooms"].get(rkey, 0) + 1
            result["projects"][pkey] = result["projects"].get(pkey, 0) + 1
                
    return result


@app.post("/rooms/{room_id}/read")
def mark_room_read(
    room_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    """Mark a room as read by updating last_read_at."""
    from datetime import datetime, timezone

    room = require_room_access(db, room_id, current_user.id)
    mem = db.query(models.RoomMember).filter(
        models.RoomMember.room_id == room_id,
        models.RoomMember.user_id == current_user.id,
    ).first()
    if not mem:
        mem = models.RoomMember(
            user_id=current_user.id,
            room_id=room.id,
            role="member",
            status="joined",
        )
        db.add(mem)
    mem.last_read_at = datetime.now(timezone.utc)
    db.commit()
    return {"status": "ok"}

@app.patch("/projects/{project_id}/visibility")
def toggle_project_visibility(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if project.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the project owner can change visibility")
    project.is_public = not project.is_public
    db.commit()
    db.refresh(project)
    return {"id": project.id, "name": project.name, "is_public": project.is_public}

@app.delete("/projects/{project_id}")
def delete_project(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if project.owner_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the project owner can delete this project")

    cleanup_attachments_for_project(db, project_id)
    
    db.delete(project)
    db.commit()
    return {"status": "deleted", "id": project_id}

@app.delete("/rooms/{room_id}")
def delete_room(room_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    room = db.query(models.Room).filter(models.Room.id == room_id).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    
    project = db.query(models.Project).filter(models.Project.id == room.project_id).first()
    pm = get_joined_project_membership(db, room.project_id, current_user.id) if project else None
    if not project or (project.owner_id != current_user.id and (not pm or pm.role != "admin")):
        raise HTTPException(status_code=403, detail="Only project admins can delete rooms")

    cleanup_attachments_for_room(db, room_id)
        
    db.delete(room)
    db.commit()
    return {"status": "deleted", "id": room_id}


@app.post("/seed-defaults")
def seed_default_projects(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    """Create default learning projects and channels owned by the current user."""
    defaults = {
        "Python Basics": ["general", "help", "exercises", "resources", "show-your-code"],
        "Web Development": ["general", "html-css", "javascript", "react", "backend", "resources"],
        "Data Science": ["general", "python-data", "visualization", "ml-basics", "datasets", "help"],
        "Algorithms & DSA": ["general", "arrays-strings", "trees-graphs", "dynamic-programming", "help", "daily-challenge"],
        "DevOps & Cloud": ["general", "docker", "ci-cd", "cloud-platforms", "linux", "resources"],
    }
    created = []
    for proj_name, channels in defaults.items():
        existing = db.query(models.Project).filter(models.Project.name == proj_name).first()
        if existing:
            continue  # skip if already exists
        project = models.Project(name=proj_name, owner_id=current_user.id, is_public=True)
        db.add(project)
        db.flush()  # get project.id
        # Add owner as admin member
        db.add(models.ProjectMember(user_id=current_user.id, project_id=project.id, role="admin", status="joined"))
        for ch_name in channels:
            room = models.Room(name=ch_name, project_id=project.id, creator_id=current_user.id, is_private=False)
            db.add(room)
            db.flush()
            db.add(models.RoomMember(user_id=current_user.id, room_id=room.id, role="admin", status="joined"))
        created.append(proj_name)
    db.commit()
    return {"status": "ok", "created": created, "skipped": len(defaults) - len(created)}


# -------- MESSAGES --------

ALLOWED_MESSAGE_TYPES = {"text", "code"}
ALLOWED_CODE_LANGUAGES = SUPPORTED_LANGUAGES


@app.post("/messages")
def create_message(message: schemas.MessageCreate, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    message_language = (message.language.value if hasattr(message.language, "value") else message.language) or "python"

    # Validate message type and language
    if message.type not in ALLOWED_MESSAGE_TYPES:
        raise HTTPException(status_code=400, detail=f"Invalid message type. Must be one of: {', '.join(ALLOWED_MESSAGE_TYPES)}")
    if message.type == "code" and message_language not in ALLOWED_CODE_LANGUAGES:
        raise HTTPException(status_code=400, detail=f"Unsupported language. Must be one of: {', '.join(ALLOWED_CODE_LANGUAGES)}")

    require_room_access(db, message.room_id, current_user.id)
    if message.reply_to_id is not None:
        parent = db.query(models.Message.id).filter(
            models.Message.id == message.reply_to_id,
            models.Message.room_id == message.room_id,
        ).first()
        if not parent:
            raise HTTPException(status_code=400, detail="Invalid reply target")

    db_message = models.Message(
        room_id=message.room_id,
        sender=current_user.username,
        type=message.type,
        language=message_language if message.type == "code" else None,
        content=message.content,
        reply_to_id=message.reply_to_id,
    )
    db.add(db_message)
    db.commit()
    db.refresh(db_message)

    persist_message_attachments(
        db,
        db_message.id,
        [a.model_dump() if hasattr(a, "model_dump") else a for a in (message.attachments or [])]
    )
    db.commit()
    db.refresh(db_message)

    execution_result = None

    if message.type == "code":
        execution_result = execute_code(
            code=message.content,
            language=message_language,
            stdin_text=message.stdin or "",
        )

    if execution_result:
        exec_entry = CodeExecution(
            message_id=db_message.id,
            stdout=execution_result["stdout"],
            stderr=execution_result["stderr"],
            status=execution_result["status"],
            runtime=execution_result.get("runtime")
        )

        db.add(exec_entry)
        db.commit()
        db.refresh(exec_entry)

        execution_result["db_id"] = exec_entry.id


    return {
        "message": jsonable_encoder(schemas.MessageResponse.model_validate(db_message)),
        "execution": execution_result
    }

@app.get("/messages/{room_id}")
def get_messages(
    room_id: int,
    limit: int = 200,
    offset: int = 0,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    require_room_access(db, room_id, current_user.id)
    # Clamp limit to a reasonable maximum
    limit = min(max(1, limit), 500)
    offset = max(0, offset)

    # Check if user has cleared this chat recently
    member = db.query(models.RoomMember).filter(
        models.RoomMember.room_id == room_id,
        models.RoomMember.user_id == current_user.id,
        models.RoomMember.status == "joined",
    ).first()

    query = (
        db.query(models.Message)
        .options(
            joinedload(models.Message.execution),
            selectinload(models.Message.attachments),
            joinedload(models.Message.reply_to).selectinload(models.Message.attachments),
        )
        .filter(models.Message.room_id == room_id)
    )
    
    if member and member.cleared_at:
        query = query.filter(models.Message.timestamp > member.cleared_at)
        
    messages = query.order_by(models.Message.timestamp.asc()).offset(offset).limit(limit).all()

    response = []
    for m in messages:
        msg_dict = schemas.MessageResponse.model_validate(m).model_dump()
        if msg_dict.get("reply_to"):
            msg_dict["reply_to"].pop("reply_to", None)

        exec_obj = m.execution
        execution = (
            schemas.CodeExecutionResponse.model_validate(exec_obj).model_dump()
            if exec_obj
            else None
        )

        response.append({
            "message": msg_dict,
            "execution": execution,
        })

    return response


@app.put("/messages/{message_id}")
async def edit_message(message_id: int, edit_data: schemas.MessageEdit, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    msg = db.query(models.Message).filter(models.Message.id == message_id).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    require_room_access(db, msg.room_id, current_user.id)
    if msg.sender != current_user.username:
        raise HTTPException(status_code=403, detail="You can only edit your own messages")
    if msg.is_deleted:
        raise HTTPException(status_code=400, detail="Cannot edit a deleted message")

    msg.content = edit_data.content
    msg.is_edited = True
    db.commit()
    db.refresh(msg)
    
    # Broadcast edit to room
    await manager.broadcast(msg.room_id, {
        "type": "message_update",
        "message": jsonable_encoder(schemas.MessageResponse.model_validate(msg))
    })
    
    return {"status": "success", "message": msg}


@app.delete("/messages/{message_id}")
async def delete_message(message_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    msg = db.query(models.Message).filter(models.Message.id == message_id).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    require_room_access(db, msg.room_id, current_user.id)
    if msg.sender != current_user.username:
        raise HTTPException(status_code=403, detail="You can only delete your own messages")

    # Clean up attachment files from disk
    attachments = db.query(models.MessageAttachment).filter(
        models.MessageAttachment.message_id == message_id
    ).all()
    for att in attachments:
        try:
            file_path = (UPLOAD_DIR / Path(att.url).name).resolve()
            if file_path.parent == UPLOAD_DIR and file_path.exists():
                file_path.unlink()
        except Exception:
            pass  # Best-effort cleanup

    msg.is_deleted = True
    # We clear the content to save space and ensure privacy, while keeping the record
    msg.content = ""
    db.commit()
    db.refresh(msg)
    
    # Broadcast deletion to room
    await manager.broadcast(msg.room_id, {
        "type": "message_delete",
        "message_id": msg.id,
        "room_id": msg.room_id
    })
    
    return {"status": "success", "message": msg}


@app.delete("/messages/room/{room_id}")
def clear_room_messages(room_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    from datetime import datetime, timezone
    
    room = require_room_access(db, room_id, current_user.id)

    member = db.query(models.RoomMember).filter(
        models.RoomMember.room_id == room_id,
        models.RoomMember.user_id == current_user.id,
        models.RoomMember.status == "joined",
    ).first()
    
    if not member:
        member = models.RoomMember(
            user_id=current_user.id,
            room_id=room.id,
            role="member",
            status="joined",
        )
        db.add(member)

    member.cleared_at = datetime.now(timezone.utc)
    db.commit()
    
    return {"status": "cleared", "room_id": room_id}
  
# --------------- ACCESS CONTROL (INVITES & REQUESTS) ---------------

from pydantic import BaseModel as _PydanticBaseModel

class InviteRequest(_PydanticBaseModel):
    username: str

@app.post("/invites/room/{room_id}")
def invite_to_room(
    room_id: int,
    payload: InviteRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    room = db.query(models.Room).filter(models.Room.id == room_id).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")

    # Only admin can invite
    requester_membership = db.query(models.RoomMember).filter(
        models.RoomMember.room_id == room_id,
        models.RoomMember.user_id == current_user.id
    ).first()
    if not requester_membership or requester_membership.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can invite")

    invitee = db.query(models.User).filter(models.User.username == payload.username).first()
    if not invitee:
        raise HTTPException(status_code=404, detail="User not found")

    existing_member = db.query(models.RoomMember).filter(
        models.RoomMember.room_id == room_id,
        models.RoomMember.user_id == invitee.id,
        models.RoomMember.status == "joined"
    ).first()
    if existing_member:
        raise HTTPException(status_code=400, detail="User is already a member")

    existing_invite = db.query(models.Invite).filter(
        models.Invite.target_id == room_id,
        models.Invite.target_type == "room",
        models.Invite.invitee_id == invitee.id,
        models.Invite.status == "pending"
    ).first()
    if existing_invite:
        raise HTTPException(status_code=400, detail="Invite already pending")

    invite = models.Invite(
        inviter_id=current_user.id,
        invitee_id=invitee.id,
        target_id=room_id,
        target_type="room",
        status="pending"
    )
    db.add(invite)
    
    # Optionally, also add them as "invited" RoomMember so old logic still kinda maps,
    # but strictly speaking, the Invite table represents pending invites now.
    db.commit()
    return {"status": "invited", "username": invitee.username}


@app.get("/invites/me", response_model=list[schemas.InviteResponse])
def get_my_invites(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    invites = (
        db.query(models.Invite)
        .options(joinedload(models.Invite.inviter))
        .filter(
            models.Invite.invitee_id == current_user.id,
            models.Invite.status == "pending",
        )
        .all()
    )
    room_ids = [inv.target_id for inv in invites if inv.target_type == "room"]
    project_ids = [inv.target_id for inv in invites if inv.target_type == "project"]
    room_names = {
        r.id: r.name
        for r in db.query(models.Room.id, models.Room.name).filter(models.Room.id.in_(room_ids)).all()
    } if room_ids else {}
    project_names = {
        p.id: p.name
        for p in db.query(models.Project.id, models.Project.name).filter(models.Project.id.in_(project_ids)).all()
    } if project_ids else {}

    for inv in invites:
        inv.inviter_name = inv.inviter.username if inv.inviter else "Unknown"
        if inv.target_type == "room":
            inv.target_name = room_names.get(inv.target_id, f"Room {inv.target_id}")
        elif inv.target_type == "project":
            inv.target_name = project_names.get(inv.target_id, f"Project {inv.target_id}")
    return invites


@app.get("/requests/incoming")
def get_incoming_requests(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    """Get all pending access requests for projects/rooms the current user is admin of."""
    owned_projects = db.query(models.Project.id).filter(models.Project.owner_id == current_user.id).all()
    owned_project_ids = [p[0] for p in owned_projects]

    owned_room_ids = []
    if owned_project_ids:
        owned_rooms = db.query(models.Room.id).filter(models.Room.project_id.in_(owned_project_ids)).all()
        owned_room_ids = [r[0] for r in owned_rooms]

    filters = []
    if owned_project_ids:
        filters.append(
            (models.AccessRequest.target_type == "project") & (models.AccessRequest.target_id.in_(owned_project_ids))
        )
    if owned_room_ids:
        filters.append(
            (models.AccessRequest.target_type == "room") & (models.AccessRequest.target_id.in_(owned_room_ids))
        )
    if not filters:
        return []

    reqs = (
        db.query(models.AccessRequest)
        .options(joinedload(models.AccessRequest.user))
        .filter(
            models.AccessRequest.status == "pending",
            or_(*filters),
        )
        .all()
    )

    room_ids = [r.target_id for r in reqs if r.target_type == "room"]
    project_ids = [r.target_id for r in reqs if r.target_type == "project"]
    room_names = {
        rm.id: rm.name
        for rm in db.query(models.Room.id, models.Room.name).filter(models.Room.id.in_(room_ids)).all()
    } if room_ids else {}
    project_names = {
        pr.id: pr.name
        for pr in db.query(models.Project.id, models.Project.name).filter(models.Project.id.in_(project_ids)).all()
    } if project_ids else {}

    for r in reqs:
        r.username = r.user.username if r.user else "Unknown"
        if r.target_type == "room":
            r.target_name = room_names.get(r.target_id, f"Room {r.target_id}")
        elif r.target_type == "project":
            r.target_name = project_names.get(r.target_id, f"Project {r.target_id}")
    return reqs


@app.get("/invites/me/count")
def get_my_invite_count(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    invite_count = db.query(models.Invite).filter(
        models.Invite.invitee_id == current_user.id,
        models.Invite.status == "pending"
    ).count()

    # Also count incoming access requests for admin's projects/rooms
    owned_projects = db.query(models.Project.id).filter(models.Project.owner_id == current_user.id).all()
    owned_project_ids = [p[0] for p in owned_projects]
    request_count = 0
    if owned_project_ids:
        owned_rooms = db.query(models.Room.id).filter(models.Room.project_id.in_(owned_project_ids)).all()
        owned_room_ids = [r[0] for r in owned_rooms]
        filters = [
            (models.AccessRequest.target_type == "project") & (models.AccessRequest.target_id.in_(owned_project_ids))
        ]
        if owned_room_ids:
            filters.append(
                (models.AccessRequest.target_type == "room") & (models.AccessRequest.target_id.in_(owned_room_ids))
            )
        request_count = db.query(models.AccessRequest).filter(
            models.AccessRequest.status == "pending",
            or_(*filters)
        ).count()

    return {"count": invite_count + request_count}


class InviteAction(_PydanticBaseModel):
    action: str # "accept" or "decline"

def _ensure_joined_project_member(db: Session, project_id: int, user_id: int):
    pm = db.query(models.ProjectMember).filter(
        models.ProjectMember.project_id == project_id,
        models.ProjectMember.user_id == user_id,
    ).first()
    if pm:
        pm.status = "joined"
    else:
        db.add(models.ProjectMember(user_id=user_id, project_id=project_id, role="member", status="joined"))


def _ensure_joined_room_member(db: Session, room_id: int, user_id: int):
    room = db.query(models.Room).filter(models.Room.id == room_id).first()
    if room:
        _ensure_joined_project_member(db, room.project_id, user_id)
    rm = db.query(models.RoomMember).filter(
        models.RoomMember.room_id == room_id,
        models.RoomMember.user_id == user_id,
    ).first()
    if rm:
        rm.status = "joined"
    else:
        db.add(models.RoomMember(user_id=user_id, room_id=room_id, role="member", status="joined"))


@app.patch("/invites/{invite_id}")
def respond_to_invite(
    invite_id: int,
    payload: InviteAction,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    invite = db.query(models.Invite).filter(
        models.Invite.id == invite_id,
        models.Invite.invitee_id == current_user.id,
        models.Invite.status == "pending"
    ).first()
    if not invite:
        raise HTTPException(status_code=404, detail="Invite not found or already processed")

    if payload.action == "accept":
        invite.status = "accepted"
        if invite.target_type == "room":
            _ensure_joined_room_member(db, invite.target_id, current_user.id)
        elif invite.target_type == "project":
            _ensure_joined_project_member(db, invite.target_id, current_user.id)
                
    elif payload.action == "decline":
        invite.status = "declined"
    else:
        raise HTTPException(status_code=400, detail="Invalid action")

    db.commit()
    return {"status": invite.status}



@app.post("/invites/project/{project_id}")
def invite_to_project(
    project_id: int,
    payload: InviteRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    requester_membership = db.query(models.ProjectMember).filter(
        models.ProjectMember.project_id == project_id,
        models.ProjectMember.user_id == current_user.id
    ).first()
    if not requester_membership or requester_membership.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can invite")

    invitee = db.query(models.User).filter(models.User.username == payload.username).first()
    if not invitee:
        raise HTTPException(status_code=404, detail="User not found")

    existing_member = db.query(models.ProjectMember).filter(
        models.ProjectMember.project_id == project_id,
        models.ProjectMember.user_id == invitee.id,
        models.ProjectMember.status == "joined"
    ).first()
    if existing_member:
        raise HTTPException(status_code=400, detail="User is already a member")

    existing_invite = db.query(models.Invite).filter(
        models.Invite.target_id == project_id,
        models.Invite.target_type == "project",
        models.Invite.invitee_id == invitee.id,
        models.Invite.status == "pending"
    ).first()
    if existing_invite:
        raise HTTPException(status_code=400, detail="Invite already pending")

    invite = models.Invite(
        inviter_id=current_user.id,
        invitee_id=invitee.id,
        target_id=project_id,
        target_type="project",
        status="pending"
    )
    db.add(invite)
    db.commit()
    return {"status": "invited", "username": invitee.username}


@app.post("/requests/room/{room_id}")
def request_join_room(room_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    room = db.query(models.Room).filter(models.Room.id == room_id).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
        
    existing_mem = db.query(models.RoomMember).filter(
        models.RoomMember.room_id == room_id,
        models.RoomMember.user_id == current_user.id,
        models.RoomMember.status == "joined"
    ).first()
    if existing_mem:
        raise HTTPException(status_code=400, detail="Already a member")

    existing_req = db.query(models.AccessRequest).filter(
        models.AccessRequest.target_id == room_id,
        models.AccessRequest.target_type == "room",
        models.AccessRequest.user_id == current_user.id,
        models.AccessRequest.status == "pending"
    ).first()
    if existing_req:
        raise HTTPException(status_code=400, detail="Request already pending")

    req = models.AccessRequest(
        user_id=current_user.id,
        target_id=room_id,
        target_type="room",
        status="pending"
    )
    db.add(req)
    db.commit()
    return {"status": "requested"}


@app.post("/requests/project/{project_id}")
def request_join_project(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    proj = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
        
    existing_mem = db.query(models.ProjectMember).filter(
        models.ProjectMember.project_id == project_id,
        models.ProjectMember.user_id == current_user.id,
        models.ProjectMember.status == "joined"
    ).first()
    if existing_mem:
        raise HTTPException(status_code=400, detail="Already a member")

    existing_req = db.query(models.AccessRequest).filter(
        models.AccessRequest.target_id == project_id,
        models.AccessRequest.target_type == "project",
        models.AccessRequest.user_id == current_user.id,
        models.AccessRequest.status == "pending"
    ).first()
    if existing_req:
        raise HTTPException(status_code=400, detail="Request already pending")

    req = models.AccessRequest(
        user_id=current_user.id,
        target_id=project_id,
        target_type="project",
        status="pending"
    )
    db.add(req)
    db.commit()
    return {"status": "requested"}


@app.get("/requests/{target_type}/{target_id}", response_model=list[schemas.AccessRequestResponse])
def get_pending_requests(
    target_type: str, 
    target_id: int, 
    db: Session = Depends(get_db), 
    current_user: models.User = Depends(get_current_user)
):
    # Check if admin
    if target_type == "room":
        mem = db.query(models.RoomMember).filter(
            models.RoomMember.room_id == target_id,
            models.RoomMember.user_id == current_user.id
        ).first()
    elif target_type == "project":
        mem = db.query(models.ProjectMember).filter(
            models.ProjectMember.project_id == target_id,
            models.ProjectMember.user_id == current_user.id
        ).first()
    else:
        raise HTTPException(status_code=400, detail="Invalid target type")

    if not mem or mem.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can view requests")

    reqs = db.query(models.AccessRequest).filter(
        models.AccessRequest.target_id == target_id,
        models.AccessRequest.target_type == target_type,
        models.AccessRequest.status == "pending"
    ).all()
    for r in reqs:
        r.username = r.user.username if r.user else "Unknown"
    return reqs


@app.patch("/requests/{request_id}")
def respond_to_request(
    request_id: int,
    payload: dict, # {"action": "approve" | "deny"}
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    req = db.query(models.AccessRequest).filter(
        models.AccessRequest.id == request_id, 
        models.AccessRequest.status == "pending"
    ).first()
    if not req:
        raise HTTPException(status_code=404, detail="Request not found or processed")

    # Check admin
    if req.target_type == "room":
        mem = db.query(models.RoomMember).filter(
            models.RoomMember.room_id == req.target_id,
            models.RoomMember.user_id == current_user.id
        ).first()
    else:
        mem = db.query(models.ProjectMember).filter(
            models.ProjectMember.project_id == req.target_id,
            models.ProjectMember.user_id == current_user.id
        ).first()

    if not mem or mem.role != "admin":
        raise HTTPException(status_code=403, detail="Only admins can approve requests")

    action = payload.get("action")
    if action == "approve":
        req.status = "approved"
        if req.target_type == "room":
            _ensure_joined_room_member(db, req.target_id, req.user_id)
        else:
            _ensure_joined_project_member(db, req.target_id, req.user_id)
    elif action == "deny":
        req.status = "denied"
    else:
        raise HTTPException(status_code=400, detail="Invalid action")

    db.commit()
    return {"status": req.status}


@app.get("/rooms/{room_id}/members", response_model=list[schemas.RoomMemberResponse])
def get_room_members(
    room_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    room = db.query(models.Room).filter(models.Room.id == room_id).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    require_project_membership(db, room.project_id, current_user.id)

    members = (
        db.query(models.RoomMember)
        .options(joinedload(models.RoomMember.user))
        .filter(
            models.RoomMember.room_id == room_id,
            models.RoomMember.status == "joined",
        )
        .all()
    )

    if room.is_private:
        is_member = any(m.user_id == current_user.id for m in members)
        if not is_member:
            raise HTTPException(status_code=403, detail="Not a member of this private room")
            
    for m in members:
        m.nickname = m.user.nickname if m.user else None
        m.gender = m.user.gender if m.user else None
        m.avatar_url = m.user.avatar_url if m.user else None

    return members


@app.get("/projects/{project_id}/members", response_model=list[schemas.ProjectMemberResponse])
def get_project_members(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    members = (
        db.query(models.ProjectMember)
        .options(joinedload(models.ProjectMember.user))
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.status == "joined",
        )
        .all()
    )
    
    # Ensure requester has access
    is_member = any(m.user_id == current_user.id for m in members)
    if not is_member:
        raise HTTPException(status_code=403, detail="Not a member of this project")
        
    for m in members:
        m.username = m.user.username if m.user else "Unknown"
        m.nickname = m.user.nickname if m.user else None
        m.gender = m.user.gender if m.user else "neutral"
        m.avatar_url = m.user.avatar_url if m.user else None

    return members


@app.get("/rooms/{room_id}/online")
def get_room_online_users(
    room_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    require_room_access(db, room_id, current_user.id)
    # Returns list of usernames currently online in this room
    return {"online": manager.get_online_users(room_id)}


# -------------------- WEBSOCKET (with JWT auth) --------------------

async def get_ws_user(token: str, db: Session) -> models.User:
    """Validate JWT token for WebSocket auth."""
    credentials_exception = WebSocketDisconnect(code=4001)
    try:
        payload = jwt.decode(token, auth.SECRET_KEY, algorithms=[auth.ALGORITHM])
        username: str = payload.get("sub")
        if username is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception
    user = db.query(models.User).filter(models.User.username == username).first()
    if user is None:
        raise credentials_exception
    return user


@app.websocket("/ws/{room_id}")
async def websocket_endpoint(websocket: WebSocket, room_id: int, token: str = ""):
    await websocket.accept()

    db = SessionLocal()
    try:
        if not token:
            try:
                first_event = await websocket.receive_json()
            except Exception:
                raise WebSocketDisconnect(code=4001)
            if first_event.get("type") != "auth" or not isinstance(first_event.get("token"), str):
                raise WebSocketDisconnect(code=4001)
            token = first_event.get("token", "")

        current_user = await get_ws_user(token, db)
        try:
            require_room_access(db, room_id, current_user.id)
        except HTTPException:
            raise WebSocketDisconnect(code=4003)
    except WebSocketDisconnect as exc:
        await websocket.close(code=exc.code)
        return
    finally:
        db.close()

    await manager.connect(room_id, websocket, current_user.username)
    # Broadcast join presence event
    await manager.broadcast(room_id, {
        "type": "presence",
        "online": manager.get_online_users(room_id)
    })

    try:
        while True:
            data = await websocket.receive_json()

            # Handle ping keepalive
            if data.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
                continue

            # Handle typing events — just broadcast, don't save
            if data.get("type") == "typing":
                await manager.broadcast(room_id, {
                    "type": "typing",
                    "username": current_user.username
                })
                continue

            msg_type = data.get("type")
            content = data.get("content")
            if msg_type not in {"text", "code"} or not isinstance(content, str):
                continue
            if len(content) > 20_000:
                continue
            language = (data.get("language") or "python") if msg_type == "code" else None
            if msg_type == "code" and language not in ALLOWED_CODE_LANGUAGES:
                continue

            raw_attachments = data.get("attachments") or []
            attachments = [a for a in raw_attachments if isinstance(a, dict)]
            if not content.strip() and not attachments:
                continue

            reply_to_id = data.get("reply_to_id")
            stdin_text = data.get("stdin") or ""

            message_id = None
            base_payload = None

            db = SessionLocal()
            try:
                if reply_to_id is not None:
                    parent_ok = db.query(models.Message.id).filter(
                        models.Message.id == reply_to_id,
                        models.Message.room_id == room_id,
                    ).first()
                    if not parent_ok:
                        reply_to_id = None

                db_message = models.Message(
                    room_id=room_id,
                    sender=current_user.username,
                    type=msg_type,
                    language=language,
                    content=content,
                    reply_to_id=reply_to_id,
                )
                db.add(db_message)
                db.commit()
                db.refresh(db_message)

                persist_message_attachments(db, db_message.id, attachments)
                db.commit()
                db.refresh(db_message)

                message_id = db_message.id
                msg_response_dict = jsonable_encoder(schemas.MessageResponse.model_validate(db_message))
                if db_message.reply_to:
                    msg_response_dict["reply_to"] = jsonable_encoder(schemas.MessageResponse.model_validate(db_message.reply_to))
                    msg_response_dict["reply_to"].pop("reply_to", None)

                base_payload = {
                    "message": msg_response_dict,
                    "execution": None
                }
            except Exception as exc:
                logging.exception("Error saving WebSocket message in room %s: %s", room_id, exc)
                base_payload = None
            finally:
                db.close()

            if not base_payload:
                continue

            await manager.broadcast(room_id, base_payload)

            # Code execution (non-blocking via asyncio.to_thread, DB session already closed)
            if msg_type == "code" and language and message_id is not None:
                await manager.broadcast(room_id, {
                    "message": base_payload["message"],
                    "execution": {"status": "running"},
                })

                execution_result = await asyncio.to_thread(
                    execute_code,
                    content,
                    language,
                    stdin_text,
                )

                exec_db = SessionLocal()
                try:
                    exec_entry = CodeExecution(
                        message_id=message_id,
                        stdout=execution_result["stdout"],
                        stderr=execution_result["stderr"],
                        status=execution_result["status"],
                        runtime=execution_result.get("runtime"),
                    )
                    exec_db.add(exec_entry)
                    exec_db.commit()
                    exec_db.refresh(exec_entry)

                    await manager.broadcast(room_id, {
                        "message": base_payload["message"],
                        "execution": {
                            "id": exec_entry.id,
                            "stdout": exec_entry.stdout,
                            "stderr": exec_entry.stderr,
                            "status": exec_entry.status,
                            "runtime": exec_entry.runtime,
                        },
                    })
                except Exception as exc:
                    logging.exception("Error persisting execution result in room %s: %s", room_id, exc)
                finally:
                    exec_db.close()

    except WebSocketDisconnect:
        manager.disconnect(room_id, websocket, current_user.username)
        # Broadcast leave presence event
        await manager.broadcast(room_id, {
            "type": "presence",
            "online": manager.get_online_users(room_id)
        })
