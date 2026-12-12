
import os
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from pwdlib import PasswordHash
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from database import SessionLocal
from models import User


router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])

password_hash = PasswordHash.recommended()
bearer_scheme = HTTPBearer(auto_error=False)

JWT_ALGORITHM = "HS256"
TOKEN_EXPIRE_MINUTES = 60


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_jwt_secret():
    secret = os.getenv("AEGIS_JWT_SECRET", "")

    if len(secret) < 32:
        raise HTTPException(
            status_code=503,
            detail="Authentication is not configured securely. Set AEGIS_JWT_SECRET."
        )

    return secret


class RegisterInput(BaseModel):
    username: str = Field(min_length=3, max_length=100)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=12, max_length=128)


class LoginInput(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=128)


class BootstrapAdminInput(BaseModel):
    username: str = Field(min_length=3, max_length=100)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=12, max_length=128)
    bootstrap_secret: str = Field(min_length=1, max_length=256)


def create_access_token(user: User):
    now = datetime.now(timezone.utc)

    payload = {
        "sub": str(user.id),
        "iat": now,
        "exp": now + timedelta(minutes=TOKEN_EXPIRE_MINUTES)
    }

    return jwt.encode(
        payload,
        get_jwt_secret(),
        algorithm=JWT_ALGORITHM
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Session = Depends(get_db)
):
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"}
        )

    try:
        payload = jwt.decode(
            credentials.credentials,
            get_jwt_secret(),
            algorithms=[JWT_ALGORITHM]
        )

        user_id = payload.get("sub")

        if not user_id:
            raise ValueError("Missing user ID")

    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=401,
            detail="Session expired. Please log in again."
        )
    except (jwt.InvalidTokenError, ValueError):
        raise HTTPException(
            status_code=401,
            detail="Invalid authentication token."
        )

    user = db.query(User).filter(User.id == int(user_id)).first()

    if not user or not user.is_active:
        raise HTTPException(
            status_code=401,
            detail="User account is unavailable."
        )

    return user


def require_roles(*allowed_roles):
    def role_checker(user: User = Depends(get_current_user)):
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail="Your account role does not permit this action."
            )
        return user

    return role_checker


@router.post("/register")
def register(
    payload: RegisterInput,
    db: Session = Depends(get_db)
):
    username = payload.username.strip()
    email = payload.email.strip().lower()

    if not username or "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(
            status_code=422,
            detail="Enter a valid username and email address."
        )

    existing = db.query(User).filter(
        (User.username == username) | (User.email == email)
    ).first()

    if existing:
        raise HTTPException(
            status_code=409,
            detail="Username or email is already registered."
        )

    user = User(
        username=username,
        email=email,
        hashed_password=password_hash.hash(payload.password),
        role="Viewer",
        is_active=True
    )

    db.add(user)
    db.commit()
    db.refresh(user)

    return {
        "message": "Registration successful. You can now log in.",
        "user": {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "role": user.role
        }
    }


@router.post("/bootstrap-admin")
def bootstrap_admin(
    payload: BootstrapAdminInput,
    db: Session = Depends(get_db)
):
    configured_secret = os.getenv("AEGIS_BOOTSTRAP_SECRET", "")

    if len(configured_secret) < 32 or not secrets.compare_digest(
        payload.bootstrap_secret,
        configured_secret
    ):
        raise HTTPException(
            status_code=403,
            detail="Invalid or unconfigured bootstrap secret."
        )

    if db.query(User).filter(User.role == "Administrator").count() > 0:
        raise HTTPException(
            status_code=409,
            detail="An Administrator account already exists."
        )

    username = payload.username.strip()
    email = payload.email.strip().lower()

    if not username or "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(
            status_code=422,
            detail="Enter a valid username and email address."
        )

    existing = db.query(User).filter(
        (User.username == username) | (User.email == email)
    ).first()

    if existing:
        raise HTTPException(
            status_code=409,
            detail="Username or email is already registered."
        )

    user = User(
        username=username,
        email=email,
        hashed_password=password_hash.hash(payload.password),
        role="Administrator",
        is_active=True
    )

    db.add(user)
    db.commit()
    db.refresh(user)

    return {
        "message": "Administrator account created successfully.",
        "user": {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "role": user.role
        }
    }


@router.post("/login")
def login(
    payload: LoginInput,
    db: Session = Depends(get_db)
):
    user = db.query(User).filter(
        User.username == payload.username.strip()
    ).first()

    if (
        not user
        or not user.is_active
        or not password_hash.verify(
            payload.password,
            user.hashed_password
        )
    ):
        raise HTTPException(
            status_code=401,
            detail="Incorrect username or password."
        )

    return {
        "access_token": create_access_token(user),
        "token_type": "bearer",
        "expires_in": TOKEN_EXPIRE_MINUTES * 60,
        "user": {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "role": user.role
        }
    }


@router.get("/me")
def get_me(user: User = Depends(get_current_user)):
    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "role": user.role,
        "is_active": user.is_active
    }
