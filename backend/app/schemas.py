from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


MatchStatus = Literal["SCHEDULED", "FIRST_HALF", "HALF_TIME", "SECOND_HALF", "FULL_TIME"]
MatchStage = Literal["GROUP", "SEMI_FINAL", "FINAL"]
EventType = Literal["GOAL", "OWN_GOAL", "YELLOW_CARD", "RED_CARD"]
HalfType = Literal["FIRST_HALF", "SECOND_HALF"]
PlayerPosition = Literal["GK", "DEF", "MID", "FWD"]


class SeasonBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    league_name: str = Field("Focus Football League", min_length=1, max_length=150)
    club_name: str = Field("Focus Club", min_length=1, max_length=150)
    logo_url: Optional[str] = None
    is_active: bool = True


class SeasonCreate(SeasonBase):
    copy_from_season_id: Optional[int] = None
    copy_players: bool = True


class CarryOverTeamsRequest(BaseModel):
    source_season_id: int
    team_ids: Optional[List[int]] = None
    include_players: bool = True


class SeasonUpdate(BaseModel):
    name: Optional[str] = None
    league_name: Optional[str] = None
    club_name: Optional[str] = None
    logo_url: Optional[str] = None
    is_active: Optional[bool] = None


class SeasonOut(SeasonBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class PlayerBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    house_name: str = Field("", max_length=150)
    jersey_number: Optional[int] = Field(None, ge=1, le=99)
    position: PlayerPosition = "MID"


class PlayerCreate(BaseModel):
    # Either link an existing global player_id OR provide name (+ optional house_name, phone)
    player_id: Optional[int] = None
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    house_name: str = Field("", max_length=150)
    phone: Optional[str] = Field(None, max_length=40)
    jersey_number: Optional[int] = Field(None, ge=1, le=99)
    position: PlayerPosition = "MID"


class PlayerUpdate(BaseModel):
    name: Optional[str] = None
    house_name: Optional[str] = None
    phone: Optional[str] = None
    jersey_number: Optional[int] = Field(None, ge=1, le=99)
    position: Optional[PlayerPosition] = None
    team_id: Optional[int] = None  # Transfer to another team in the same season


class PlayerOut(PlayerBase):
    id: int
    team_id: int
    season_id: Optional[int] = None
    goals: int = 0
    yellow_cards: int = 0
    red_cards: int = 0
    model_config = ConfigDict(from_attributes=True)


class PlayerAdminOut(PlayerOut):
    phone: Optional[str] = None


class GlobalPlayerCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    house_name: str = Field("", max_length=150)
    phone: Optional[str] = Field(None, max_length=40)
    default_position: PlayerPosition = "MID"


class GlobalPlayerUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    house_name: Optional[str] = Field(None, max_length=150)
    phone: Optional[str] = Field(None, max_length=40)
    default_position: Optional[PlayerPosition] = None


class PlayerAssignmentSummary(BaseModel):
    season_id: int
    season_name: str
    team_id: int
    team_name: str
    short_name: str
    jersey_number: Optional[int] = None
    position: str
    goals: int = 0
    yellow_cards: int = 0
    red_cards: int = 0


class GlobalPlayerOut(BaseModel):
    id: int
    name: str
    house_name: str = ""
    phone: Optional[str] = None
    default_position: str = "MID"
    created_at: datetime
    assignments: List[PlayerAssignmentSummary] = []


class BulkImportResult(BaseModel):
    created_players: int
    updated_players: int
    created_teams: int
    assigned_count: int
    skipped_rows: int
    errors: List[str] = []


class TeamBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    short_name: str = Field(..., min_length=2, max_length=10)
    manager_name: str = Field("", max_length=120)
    logo_url: Optional[str] = None
    primary_color: str = Field("#10b981", max_length=20)
    group_name: str = Field("Group A", min_length=1, max_length=40)


class TeamCreate(TeamBase):
    season_id: int
    manager_phone: Optional[str] = Field(None, max_length=40)


class TeamUpdate(BaseModel):
    name: Optional[str] = None
    short_name: Optional[str] = None
    manager_name: Optional[str] = None
    manager_phone: Optional[str] = None
    logo_url: Optional[str] = None
    primary_color: Optional[str] = None
    group_name: Optional[str] = None


class TeamSummaryOut(TeamBase):
    id: int
    season_id: int
    model_config = ConfigDict(from_attributes=True)


class TeamPublicOut(TeamSummaryOut):
    players: List[PlayerOut] = []


class TeamAdminOut(TeamSummaryOut):
    manager_phone: Optional[str] = None
    players: List[PlayerAdminOut] = []


class MatchEventCreate(BaseModel):
    team_id: int
    player_id: Optional[int] = None
    event_type: EventType
    half: Optional[HalfType] = None
    minute: Optional[int] = Field(None, ge=1, le=130)


class MatchEventOut(BaseModel):
    id: int
    match_id: int
    team_id: int
    team_short_name: Optional[str] = None
    player_id: Optional[int] = None
    player_name: Optional[str] = None
    player_jersey: Optional[int] = None
    event_type: str
    half: str
    minute: Optional[int] = None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class MatchCreate(BaseModel):
    season_id: int
    home_team_id: int
    away_team_id: int
    matchday: int = Field(1, ge=1)
    stage: MatchStage = "GROUP"
    venue: str = Field("Focus Club Ground", max_length=150)
    kickoff_at: datetime
    notes: Optional[str] = None


class MatchUpdate(BaseModel):
    home_team_id: Optional[int] = None
    away_team_id: Optional[int] = None
    matchday: Optional[int] = Field(None, ge=1)
    stage: Optional[MatchStage] = None
    venue: Optional[str] = None
    kickoff_at: Optional[datetime] = None
    notes: Optional[str] = None


class MatchPhaseUpdate(BaseModel):
    status: MatchStatus


class MatchOut(BaseModel):
    id: int
    season_id: int
    home_team: TeamSummaryOut
    away_team: TeamSummaryOut
    matchday: int
    stage: str = "GROUP"
    venue: str
    kickoff_at: datetime
    status: str
    home_score: int
    away_score: int
    half_started_at: Optional[datetime] = None
    notes: Optional[str] = None
    events: List[MatchEventOut] = []
    model_config = ConfigDict(from_attributes=True)


class StandingsRow(BaseModel):
    position: int
    team_id: int
    team_name: str
    short_name: str
    group_name: str = "Group A"
    logo_url: Optional[str] = None
    primary_color: str
    played: int
    won: int
    drawn: int
    lost: int
    goals_for: int
    goals_against: int
    goal_difference: int
    yellow_cards: int
    red_cards: int
    card_points: int = 0
    total_cards: int
    points_adjustment: int = 0
    points: int
    is_playing_live: bool = False
    qualifies_semifinal: bool = False
    tie_breaker_note: Optional[str] = None


class GroupStandingsOut(BaseModel):
    group_name: str
    rows: List[StandingsRow]


class TopScorerRow(BaseModel):
    player_id: int
    player_name: str
    jersey_number: Optional[int] = None
    position: str
    team_id: int
    team_name: str
    short_name: str
    primary_color: str
    goals: int
    yellow_cards: int
    red_cards: int


class SponsorBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    tagline: Optional[str] = Field(None, max_length=200)
    logo_url: Optional[str] = None
    display_order: int = 0
    is_active: bool = True
    season_id: Optional[int] = None


class SponsorCreate(SponsorBase):
    pass


class SponsorUpdate(BaseModel):
    name: Optional[str] = None
    tagline: Optional[str] = None
    logo_url: Optional[str] = None
    display_order: Optional[int] = None
    is_active: Optional[bool] = None
    season_id: Optional[int] = None


class SponsorOut(SponsorBase):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class TableAdjustmentCreate(BaseModel):
    season_id: int
    team_id: int
    points_delta: int
    reason: str = Field("", max_length=250)


class TableAdjustmentOut(BaseModel):
    id: int
    season_id: int
    team_id: int
    team_name: str
    points_delta: int
    reason: str
    created_at: datetime


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    username: str
    role: str
