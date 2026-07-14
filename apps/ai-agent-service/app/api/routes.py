from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional, List
import structlog

logger = structlog.get_logger()
router = APIRouter()

class ChatRequest(BaseModel):
    tenantId: str
    agentId: str
    conversationId: str
    message: str
    customerId: Optional[str] = None
    channel: str = "WEBCHAT"

class ChatResponse(BaseModel):
    content: str
    confidence: float
    intent: Optional[str] = None
    handoff: bool = False
    handoffReason: Optional[str] = None

class KnowledgeSearchRequest(BaseModel):
    tenantId: str
    query: str
    limit: int = 5
    agentId: Optional[str] = None

@router.post("/chat", response_model=ChatResponse)
async def chat(request: ChatRequest):
    """Process a chat message and return AI response"""
    from app.agents.customer_service_agent import CustomerServiceAgent
    from app.tools.knowledge_tool import KnowledgeTool
    from app.tools.calendar_tool import CalendarTool
    from app.tools.crm_tool import CRMTool
    from app.memory.conversation_memory import ConversationMemory
    from app.core.llm_factory import get_llm
    
    try:
        memory = ConversationMemory()
        history = await memory.get_history(request.conversationId)
        
        agent_config = {
            "system_prompt": "You are a helpful customer service agent.",
            "temperature": 0.7,
            "max_tokens": 2048,
            "provider": "openai",
        }
        
        agent = CustomerServiceAgent(
            tenant_id=request.tenantId,
            agent_config=agent_config,
            channel=request.channel,
            knowledge_tool=KnowledgeTool(),
            calendar_tool=CalendarTool(),
            crm_tool=CRMTool(),
        )
        
        result = await agent.run(
            message=request.message,
            history=history,
            customer_id=request.customerId,
        )
        
        # Save to memory
        await memory.add_message(request.conversationId, "CUSTOMER", request.message)
        await memory.add_message(request.conversationId, "AI", result["content"])
        
        return ChatResponse(**result)
    except Exception as e:
        logger.error("Chat error", error=str(e))
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/knowledge/search")
async def search_knowledge(request: KnowledgeSearchRequest):
    """Search knowledge base for relevant information"""
    from app.tools.knowledge_tool import KnowledgeTool
    
    tool = KnowledgeTool()
    results = await tool.search(
        tenant_id=request.tenantId,
        query=request.query,
        limit=request.limit,
    )
    return {"results": results}

@router.get("/agents/{tenant_id}")
async def get_agents(tenant_id: str):
    """Get available agents for a tenant"""
    # In production, fetch from database
    return {"agents": []}
