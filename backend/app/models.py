from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from .database import Base


def utc_now():
    return datetime.now(timezone.utc)


class Season(Base):
    __tablename__ = "seasons"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)  # e.g. "Season 5"
    league_name = Column(String(150), nullable=False, default="Focus Football League")
    club_name = Column(String(150), nullable=False, default="Focus Club")
    logo_url = Column(String(500), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    teams = relationship("Team", back_populates="season", cascade="all, delete-orphan")
    matches = relationship("Match", back_populates="season", cascade="all, delete-orphan")
    sponsors = relationship("Sponsor", back_populates="season", cascade="all, delete-orphan")
    adjustments = relationship("TableAdjustment", back_populates="season", cascade="all, delete-orphan")


class Team(Base):
    __tablename__ = "teams"

    id = Column(Integer, primary_key=True, index=True)
    season_id = Column(Integer, ForeignKey("seasons.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    short_name = Column(String(10), nullable=False)
    manager_name = Column(String(120), nullable=False, default="")
    manager_phone = Column(String(40), nullable=True)
    logo_url = Column(String(500), nullable=True)
    primary_color = Column(String(20), nullable=False, default="#10b981")
    group_name = Column(String(40), nullable=False, default="Group A")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    season = relationship("Season", back_populates="teams")
    players = relationship("Player", back_populates="team", cascade="all, delete-orphan", order_by="Player.jersey_number")


class Player(Base):
    __tablename__ = "players"

    id = Column(Integer, primary_key=True, index=True)
    team_id = Column(Integer, ForeignKey("teams.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    jersey_number = Column(Integer, nullable=True)
    position = Column(String(20), nullable=False, default="MID")  # GK, DEF, MID, FWD
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    team = relationship("Team", back_populates="players")
    events = relationship("MatchEvent", back_populates="player", cascade="all, delete-orphan")


class Match(Base):
    __tablename__ = "matches"

    id = Column(Integer, primary_key=True, index=True)
    season_id = Column(Integer, ForeignKey("seasons.id", ondelete="CASCADE"), nullable=False, index=True)
    home_team_id = Column(Integer, ForeignKey("teams.id", ondelete="CASCADE"), nullable=False)
    away_team_id = Column(Integer, ForeignKey("teams.id", ondelete="CASCADE"), nullable=False)
    matchday = Column(Integer, nullable=False, default=1)
    stage = Column(String(30), nullable=False, default="GROUP")  # GROUP | SEMI_FINAL | FINAL
    venue = Column(String(150), nullable=False, default="Focus Club Ground")
    kickoff_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    # SCHEDULED | FIRST_HALF | HALF_TIME | SECOND_HALF | FULL_TIME
    status = Column(String(20), nullable=False, default="SCHEDULED", index=True)
    home_score = Column(Integer, nullable=False, default=0)
    away_score = Column(Integer, nullable=False, default=0)
    half_started_at = Column(DateTime(timezone=True), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    season = relationship("Season", back_populates="matches")
    home_team = relationship("Team", foreign_keys=[home_team_id])
    away_team = relationship("Team", foreign_keys=[away_team_id])
    events = relationship(
        "MatchEvent",
        back_populates="match",
        cascade="all, delete-orphan",
        order_by="MatchEvent.id.asc()",
    )


class MatchEvent(Base):
    __tablename__ = "match_events"

    id = Column(Integer, primary_key=True, index=True)
    match_id = Column(Integer, ForeignKey("matches.id", ondelete="CASCADE"), nullable=False, index=True)
    team_id = Column(Integer, ForeignKey("teams.id", ondelete="CASCADE"), nullable=False)
    player_id = Column(Integer, ForeignKey("players.id", ondelete="CASCADE"), nullable=True)
    # GOAL | OWN_GOAL | YELLOW_CARD | RED_CARD
    event_type = Column(String(20), nullable=False)
    # FIRST_HALF | SECOND_HALF
    half = Column(String(20), nullable=False, default="FIRST_HALF")
    minute = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    match = relationship("Match", back_populates="events")
    team = relationship("Team")
    player = relationship("Player", back_populates="events")


class Sponsor(Base):
    __tablename__ = "sponsors"

    id = Column(Integer, primary_key=True, index=True)
    season_id = Column(Integer, ForeignKey("seasons.id", ondelete="CASCADE"), nullable=True, index=True)
    name = Column(String(150), nullable=False)
    tagline = Column(String(200), nullable=True)
    logo_url = Column(String(500), nullable=True)
    display_order = Column(Integer, nullable=False, default=0)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    season = relationship("Season", back_populates="sponsors")


class TableAdjustment(Base):
    __tablename__ = "table_adjustments"

    id = Column(Integer, primary_key=True, index=True)
    season_id = Column(Integer, ForeignKey("seasons.id", ondelete="CASCADE"), nullable=False, index=True)
    team_id = Column(Integer, ForeignKey("teams.id", ondelete="CASCADE"), nullable=False, index=True)
    points_delta = Column(Integer, nullable=False, default=0)
    reason = Column(String(250), nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    season = relationship("Season", back_populates="adjustments")
    team = relationship("Team")


class AdminUser(Base):
    __tablename__ = "admin_users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(80), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(30), nullable=False, default="ADMIN")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
