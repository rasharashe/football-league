from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from .database import Base


def utc_now():
    return datetime.now(timezone.utc)


class Season(Base):
    __tablename__ = "seasons"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    league_name = Column(String(150), nullable=False, default="Focus Football League")
    club_name = Column(String(150), nullable=False, default="Focus Kaithakkund")
    logo_url = Column(String(500), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    teams = relationship("Team", back_populates="season", cascade="all, delete-orphan")
    matches = relationship("Match", back_populates="season", cascade="all, delete-orphan")
    sponsors = relationship("Sponsor", back_populates="season", cascade="all, delete-orphan")
    adjustments = relationship("TableAdjustment", back_populates="season", cascade="all, delete-orphan")
    roster_entries = relationship("TeamPlayer", back_populates="season", cascade="all, delete-orphan")


class Team(Base):
    __tablename__ = "teams"

    id = Column(Integer, primary_key=True, index=True)
    season_id = Column(Integer, ForeignKey("seasons.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    short_name = Column(String(10), nullable=False)
    manager_name = Column(String(120), nullable=False, default="")
    manager_phone = Column(String(40), nullable=True)
    logo_url = Column(String(500), nullable=True)
    primary_color = Column(String(20), nullable=False, default="#097379")
    group_name = Column(String(40), nullable=False, default="Group A")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    season = relationship("Season", back_populates="teams")
    roster_entries = relationship(
        "TeamPlayer",
        back_populates="team",
        cascade="all, delete-orphan",
        order_by="TeamPlayer.jersey_number",
    )


class Player(Base):
    """Global player profile (independent of any single season or team)."""
    __tablename__ = "players"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False, index=True)
    house_name = Column(String(150), nullable=False, default="")
    phone = Column(String(40), nullable=True, index=True)
    default_position = Column(String(20), nullable=False, default="MID")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    season_assignments = relationship(
        "TeamPlayer",
        back_populates="player",
        cascade="all, delete-orphan",
    )
    events = relationship("MatchEvent", back_populates="player", cascade="all, delete-orphan")


class TeamPlayer(Base):
    """Links a global Player to a specific Team in a specific Season."""
    __tablename__ = "team_players"
    __table_args__ = (
        UniqueConstraint("season_id", "player_id", name="uq_season_player"),
    )

    id = Column(Integer, primary_key=True, index=True)
    season_id = Column(Integer, ForeignKey("seasons.id", ondelete="CASCADE"), nullable=False, index=True)
    team_id = Column(Integer, ForeignKey("teams.id", ondelete="CASCADE"), nullable=False, index=True)
    player_id = Column(Integer, ForeignKey("players.id", ondelete="CASCADE"), nullable=False, index=True)
    jersey_number = Column(Integer, nullable=True)
    position = Column(String(20), nullable=False, default="MID")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    season = relationship("Season", back_populates="roster_entries")
    team = relationship("Team", back_populates="roster_entries")
    player = relationship("Player", back_populates="season_assignments")


class Match(Base):
    __tablename__ = "matches"

    id = Column(Integer, primary_key=True, index=True)
    season_id = Column(Integer, ForeignKey("seasons.id", ondelete="CASCADE"), nullable=False, index=True)
    home_team_id = Column(Integer, ForeignKey("teams.id", ondelete="CASCADE"), nullable=False)
    away_team_id = Column(Integer, ForeignKey("teams.id", ondelete="CASCADE"), nullable=False)
    matchday = Column(Integer, nullable=False, default=1)
    stage = Column(String(30), nullable=False, default="GROUP")  # GROUP | SEMI_FINAL | THIRD_PLACE | FINAL
    venue = Column(String(150), nullable=False, default="Focus Club Ground")
    kickoff_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    time_tba = Column(Boolean, nullable=False, default=False)
    status = Column(String(20), nullable=False, default="SCHEDULED", index=True)
    home_score = Column(Integer, nullable=False, default=0)
    away_score = Column(Integer, nullable=False, default=0)
    home_penalties = Column(Integer, nullable=False, default=0)
    away_penalties = Column(Integer, nullable=False, default=0)
    toss_winner_team_id = Column(Integer, ForeignKey("teams.id", ondelete="SET NULL"), nullable=True)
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
    event_type = Column(String(20), nullable=False)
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
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class UploadedFile(Base):
    __tablename__ = "uploaded_files"

    id = Column(Integer, primary_key=True, index=True)
    filename = Column(String(255), unique=True, nullable=False, index=True)
    content_type = Column(String(100), nullable=False, default="image/jpeg")
    data = Column(LargeBinary, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class AppClient(Base):
    __tablename__ = "app_clients"

    id = Column(Integer, primary_key=True, index=True)
    client_id = Column(String(100), unique=True, nullable=False, index=True)
    mode = Column(String(20), nullable=False, default="browser")  # browser | installed
    platform = Column(String(20), nullable=False, default="other")  # android | ios | desktop | other
    is_installed = Column(Boolean, nullable=False, default=False)
    installed_at = Column(DateTime(timezone=True), nullable=True)
    first_seen_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    last_seen_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    visit_count = Column(Integer, nullable=False, default=1)
