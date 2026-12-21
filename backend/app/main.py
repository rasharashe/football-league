from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from .auth import verify_admin_token
from .config import FRONTEND_DIST_DIR, UPLOAD_DIR
from .database import Base, SessionLocal, engine, get_db
from .migrations import run_startup_migrations
from .models import UploadedFile
from .routers import admin, auth, public
from .seed import seed_initial_data
from .ws import manager


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    run_startup_migrations(engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="Focus Football League API",
    version="1.0.0",
    description="Backend API for Focus Club's Focus Football League tournament management & live scores.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/uploads/{filename}")
def serve_upload(filename: str, db: Session = Depends(get_db)):
    file_record = db.query(UploadedFile).filter(UploadedFile.filename == filename).first()
    if file_record:
        return Response(
            content=file_record.data,
            media_type=file_record.content_type,
            headers={"Cache-Control": "public, max-age=31536000, immutable"},
        )
    file_path = UPLOAD_DIR / filename
    if file_path.is_file():
        return FileResponse(str(file_path))
    raise HTTPException(status_code=404, detail="File not found")


app.include_router(auth.router)
app.include_router(public.router)
app.include_router(admin.router)
app.include_router(admin.matchday_router)


@app.websocket("/ws/live")
async def websocket_live(websocket: WebSocket):
    client_id = websocket.query_params.get("client_id")
    token = websocket.query_params.get("token")
    is_admin = False
    if token:
        db = SessionLocal()
        try:
            user = verify_admin_token(token, db)
            is_admin = bool(user and user.role == "ADMIN")
        finally:
            db.close()

    await manager.connect(websocket, client_id=client_id, is_admin=is_admin)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        await manager.disconnect(websocket)
    except Exception:
        await manager.disconnect(websocket)


# Serve compiled React SPA in production (e.g. single-service Render deployment)
if FRONTEND_DIST_DIR.exists() and (FRONTEND_DIST_DIR / "index.html").exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str):
        if full_path.startswith(("api/", "uploads/", "ws/")):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (FRONTEND_DIST_DIR / full_path).resolve()
        try:
            candidate.relative_to(FRONTEND_DIST_DIR.resolve())
        except ValueError:
            raise HTTPException(status_code=404, detail="Not found")
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
