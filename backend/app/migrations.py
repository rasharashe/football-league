from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine


def run_startup_migrations(engine: Engine) -> None:
    """Safely upgrade older SQLite or PostgreSQL databases to support global players & groups."""
    inspector = inspect(engine)
    table_names = set(inspector.get_table_names())
    is_postgres = engine.dialect.name.startswith("postgresql")

    with engine.begin() as conn:
        if "teams" in table_names:
            team_cols = {c["name"] for c in inspector.get_columns("teams")}
            if "group_name" not in team_cols:
                conn.execute(text("ALTER TABLE teams ADD COLUMN group_name VARCHAR(40) NOT NULL DEFAULT 'Group A'"))

        if "admin_users" in table_names:
            admin_cols = {c["name"] for c in inspector.get_columns("admin_users")}
            if "is_active" not in admin_cols:
                if is_postgres:
                    conn.execute(text("ALTER TABLE admin_users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE"))
                else:
                    conn.execute(text("ALTER TABLE admin_users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1"))

        if "matches" in table_names:
            match_cols = {c["name"] for c in inspector.get_columns("matches")}
            if "stage" not in match_cols:
                conn.execute(text("ALTER TABLE matches ADD COLUMN stage VARCHAR(30) NOT NULL DEFAULT 'GROUP'"))
            if "time_tba" not in match_cols:
                if is_postgres:
                    conn.execute(text("ALTER TABLE matches ADD COLUMN time_tba BOOLEAN NOT NULL DEFAULT FALSE"))
                else:
                    conn.execute(text("ALTER TABLE matches ADD COLUMN time_tba INTEGER NOT NULL DEFAULT 0"))
            if "home_penalties" not in match_cols:
                conn.execute(text("ALTER TABLE matches ADD COLUMN home_penalties INTEGER NOT NULL DEFAULT 0"))
            if "away_penalties" not in match_cols:
                conn.execute(text("ALTER TABLE matches ADD COLUMN away_penalties INTEGER NOT NULL DEFAULT 0"))
            if "toss_winner_team_id" not in match_cols:
                conn.execute(text("ALTER TABLE matches ADD COLUMN toss_winner_team_id INTEGER"))

        if "players" in table_names:
            player_cols = {c["name"] for c in inspector.get_columns("players")}
            if "house_name" not in player_cols:
                conn.execute(text("ALTER TABLE players ADD COLUMN house_name VARCHAR(150) NOT NULL DEFAULT ''"))
            if "phone" not in player_cols:
                conn.execute(text("ALTER TABLE players ADD COLUMN phone VARCHAR(40)"))
            if "default_position" not in player_cols:
                conn.execute(text("ALTER TABLE players ADD COLUMN default_position VARCHAR(20) NOT NULL DEFAULT 'MID'"))

            # Ensure legacy PostgreSQL players.position / team_id / jersey_number columns are migrated & cleaned up
            if is_postgres:
                if "position" in player_cols:
                    conn.execute(
                        text(
                            "UPDATE players SET default_position = COALESCE(NULLIF(position, ''), 'MID') WHERE position IS NOT NULL AND (default_position IS NULL OR default_position = 'MID')"
                        )
                    )
                    conn.execute(text("ALTER TABLE players ALTER COLUMN position DROP NOT NULL"))
                    conn.execute(text("ALTER TABLE players ALTER COLUMN position SET DEFAULT 'MID'"))
                if "team_id" in player_cols:
                    conn.execute(text("ALTER TABLE players ALTER COLUMN team_id DROP NOT NULL"))

            # Legacy schema had players.team_id directly; migrate those assignments to team_players
            if "team_id" in player_cols and "team_players" in table_names:
                legacy_rows = conn.execute(
                    text(
                        """
                        SELECT p.id, t.season_id, p.team_id, p.jersey_number, p.position
                        FROM players p
                        JOIN teams t ON p.team_id = t.id
                        WHERE p.team_id IS NOT NULL
                        """
                    )
                ).fetchall()
                for row in legacy_rows:
                    p_id, s_id, t_id, jersey, pos = row
                    exists = conn.execute(
                        text("SELECT id FROM team_players WHERE season_id = :s AND player_id = :p"),
                        {"s": s_id, "p": p_id},
                    ).first()
                    if not exists:
                        conn.execute(
                            text(
                                """
                                INSERT INTO team_players (season_id, team_id, player_id, jersey_number, position, created_at)
                                VALUES (:s, :t, :p, :j, :pos, CURRENT_TIMESTAMP)
                                """
                            ),
                            {"s": s_id, "t": t_id, "p": p_id, "j": jersey, "pos": pos or "MID"},
                        )

                if is_postgres:
                    conn.execute(text("ALTER TABLE players DROP COLUMN IF EXISTS position"))
                    conn.execute(text("ALTER TABLE players DROP COLUMN IF EXISTS jersey_number"))
                    conn.execute(text("ALTER TABLE players DROP COLUMN IF EXISTS team_id CASCADE"))
                else:
                    # SQLite doesn't support DROP NOT NULL directly; rebuild players without team_id
                    conn.execute(text("PRAGMA foreign_keys=OFF"))
                    conn.execute(
                        text(
                            """
                            CREATE TABLE players_new (
                                id INTEGER PRIMARY KEY,
                                name VARCHAR(120) NOT NULL,
                                house_name VARCHAR(150) NOT NULL DEFAULT '',
                                phone VARCHAR(40),
                                default_position VARCHAR(20) NOT NULL DEFAULT 'MID',
                                created_at DATETIME NOT NULL
                            )
                            """
                        )
                    )
                    conn.execute(
                        text(
                            """
                            INSERT INTO players_new (id, name, house_name, phone, default_position, created_at)
                            SELECT id, name, COALESCE(house_name, ''), phone, COALESCE(position, 'MID'), created_at
                            FROM players
                            """
                        )
                    )
                    conn.execute(text("DROP TABLE players"))
                    conn.execute(text("ALTER TABLE players_new RENAME TO players"))
                    conn.execute(text("CREATE INDEX ix_players_name ON players (name)"))
                    conn.execute(text("CREATE INDEX ix_players_phone ON players (phone)"))
                    conn.execute(text("PRAGMA foreign_keys=ON"))

        # Ensure uploaded_files table exists for persistent Neon/Postgres & SQLite storage
        if "uploaded_files" not in table_names:
            if is_postgres:
                conn.execute(
                    text(
                        """
                        CREATE TABLE IF NOT EXISTS uploaded_files (
                            id SERIAL PRIMARY KEY,
                            filename VARCHAR(255) UNIQUE NOT NULL,
                            content_type VARCHAR(100) NOT NULL,
                            data BYTEA NOT NULL,
                            created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
                        )
                        """
                    )
                )
                conn.execute(
                    text(
                        "CREATE INDEX IF NOT EXISTS ix_uploaded_files_filename ON uploaded_files (filename)"
                    )
                )
            else:
                conn.execute(
                    text(
                        """
                        CREATE TABLE IF NOT EXISTS uploaded_files (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            filename VARCHAR(255) UNIQUE NOT NULL,
                            content_type VARCHAR(100) NOT NULL,
                            data BLOB NOT NULL,
                            created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
                        )
                        """
                    )
                )
                conn.execute(
                    text(
                        "CREATE INDEX IF NOT EXISTS ix_uploaded_files_filename ON uploaded_files (filename)"
                    )
                )

    # Sync any existing local files in UPLOAD_DIR to DB if not already stored
    try:
        from .config import UPLOAD_DIR
        import mimetypes
        if UPLOAD_DIR.exists():
            with engine.begin() as conn:
                for file_path in UPLOAD_DIR.iterdir():
                    if file_path.is_file() and not file_path.name.startswith("."):
                        exists = conn.execute(
                            text("SELECT 1 FROM uploaded_files WHERE filename = :fn"),
                            {"fn": file_path.name},
                        ).first()
                        if not exists:
                            mime, _ = mimetypes.guess_type(file_path.name)
                            content_type = mime or "application/octet-stream"
                            file_bytes = file_path.read_bytes()
                            conn.execute(
                                text(
                                    """
                                    INSERT INTO uploaded_files (filename, content_type, data)
                                    VALUES (:fn, :ct, :dt)
                                    """
                                ),
                                {"fn": file_path.name, "ct": content_type, "dt": file_bytes},
                            )
    except Exception:
        pass
