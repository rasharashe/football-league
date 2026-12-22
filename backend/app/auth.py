import hashlib
import hmac
import os
from datetime import datetime, timedelta, timezone
from typing import Optional

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import ACCESS_TOKEN_EXPIRE_HOURS, JWT_ALGORITHM, SECRET_KEY
from .database import get_db
from .models import AdminUser, Match, Season

bearer_scheme = HTTPBearer(auto_error=False)

ROLE_ADMIN = "ADMIN"
ROLE_MATCHDAY = "MATCHDAY"
ALLOWED_OPERATOR_ROLES = {ROLE_ADMIN, ROLE_MATCHDAY}


def hash_password(password: str, salt: Optional[str] = None) -> str:
    if salt is None:
        salt = os.urandom(16).hex()
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return f"{salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt, expected_hex = stored_hash.split("$", 1)
    except ValueError:
        return False
    candidate = hash_password(password, salt)
    return hmac.compare_digest(candidate, stored_hash)


def create_access_token(username: str, role: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": username,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=ACCESS_TOKEN_EXPIRE_HOURS)).timestamp()),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=JWT_ALGORITHM)


def verify_admin_token(token: Optional[str], db: Session) -> Optional[AdminUser]:
    if not token:
        return None
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[JWT_ALGORITHM])
        username = payload.get("sub")
        if not username:
            return None
    except jwt.PyJWTError:
        return None
    user = db.query(AdminUser).filter(AdminUser.username == username).first()
    if not user or not user.is_active:
        return None
    return user


def get_current_admin(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AdminUser:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    token = credentials.credentials
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[JWT_ALGORITHM])
        username = payload.get("sub")
        if not username:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
    except jwt.PyJWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")

    admin = db.query(AdminUser).filter(AdminUser.username == username).first()
    if not admin:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account not found")
    if not admin.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled")
    return admin


def require_full_admin(user: AdminUser = Depends(get_current_admin)) -> AdminUser:
    if user.role != ROLE_ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Full admin access required",
        )
    return user


def require_matchday_access(user: AdminUser = Depends(get_current_admin)) -> AdminUser:
    if user.role not in ALLOWED_OPERATOR_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Matchday operator or admin access required",
        )
    return user


def ensure_can_control_season(user: AdminUser, season_id: int, db: Session) -> None:
    if user.role == ROLE_ADMIN:
        return
    season = db.query(Season).filter(Season.id == season_id).first()
    if not season or not season.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Matchday operators can only control matches in the active season",
        )


def ensure_can_control_match(user: AdminUser, match: Match, db: Session) -> None:
    ensure_can_control_season(user, match.season_id, db)
    if user.role == ROLE_ADMIN:
        return

    stage = match.stage or "GROUP"
    if stage == "GROUP":
        has_semifinals = (
            db.query(Match.id)
            .filter(Match.season_id == match.season_id, Match.stage == "SEMI_FINAL")
            .first()
            is not None
        )
        if has_semifinals:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Group stage matches are locked because Semi-Finals have been generated. Only the main admin can modify them.",
            )
    elif stage == "SEMI_FINAL":
        has_later_knockout = (
            db.query(Match.id)
            .filter(
                Match.season_id == match.season_id,
                Match.stage.in_(["THIRD_PLACE", "FINAL"]),
            )
            .first()
            is not None
        )
        if has_later_knockout:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Semi-Final matches are locked because the Final / 3rd Place match has been generated. Only the main admin can modify them.",
            )
