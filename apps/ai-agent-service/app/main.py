from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import structlog

from app.config.settings import get_settings
from app.api.routes import router
from app.core.agent_manager import AgentManager
from app.core.message_queue import MessageQueue

logger = structlog.get_logger()
settings = get_settings()

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("Starting AI Agent Service")
    app.state.agent_manager = AgentManager()
    app.state.message_queue = MessageQueue()
    await app.state.message_queue.connect()
    
    # Start consuming messages
    import asyncio
    asyncio.create_task(app.state.message_queue.consume_messages(app.state.agent_manager))
    
    yield
    
    # Shutdown
    logger.info("Shutting down AI Agent Service")
    await app.state.message_queue.disconnect()

app = FastAPI(
    title="AI Employee - AI Agent Service",
    description="AI Agent orchestration service with LangGraph",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix="/api/v1")

@app.get("/health")
async def health_check():
    return {"status": "ok", "service": "ai-agent-service"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=settings.debug)
