import structlog
from typing import Optional
from app.agents.customer_service_agent import CustomerServiceAgent
from app.memory.conversation_memory import ConversationMemory
from app.tools.calendar_tool import CalendarTool
from app.tools.knowledge_tool import KnowledgeTool
from app.tools.crm_tool import CRMTool
from app.core.message_queue import MessageQueue

logger = structlog.get_logger()

class AgentManager:
    def __init__(self):
        self.conversation_memory = ConversationMemory()
        self.calendar_tool = CalendarTool()
        self.knowledge_tool = KnowledgeTool()
        self.crm_tool = CRMTool()
    
    async def process_message(self, data: dict):
        conversation_id = data.get("conversationId")
        tenant_id = data.get("tenantId")
        agent_id = data.get("agentId")
        content = data.get("content")
        channel = data.get("channel", "WEBCHAT")
        customer_id = data.get("customerId")
        
        logger.info("Processing message", conversation_id=conversation_id, channel=channel)
        
        # Get conversation history
        history = await self.conversation_memory.get_history(conversation_id)
        
        # Get agent config
        agent_config = await self._get_agent_config(tenant_id, agent_id)
        
        # Create and run the agent
        agent = CustomerServiceAgent(
            tenant_id=tenant_id,
            agent_config=agent_config,
            channel=channel,
            knowledge_tool=self.knowledge_tool,
            calendar_tool=self.calendar_tool,
            crm_tool=self.crm_tool,
        )
        
        # Process with LangGraph
        response = await agent.run(
            message=content,
            history=history,
            customer_id=customer_id,
        )
        
        # Save to memory
        await self.conversation_memory.add_message(conversation_id, "CUSTOMER", content)
        await self.conversation_memory.add_message(conversation_id, "AI", response["content"])
        
        # Publish response
        mq = MessageQueue()
        await mq.publish("ai.response", {
            "event": "ai.response.ready",
            "data": {
                "conversationId": conversation_id,
                "content": response["content"],
                "confidence": response.get("confidence", 0.9),
                "intent": response.get("intent"),
                "handoff": response.get("handoff", False),
                "handoffReason": response.get("handoff_reason"),
                "channel": channel,
            }
        })
        
        return response
    
    async def handle_conversation_end(self, data: dict):
        conversation_id = data.get("conversationId")
        # Generate summary
        history = await self.conversation_memory.get_history(conversation_id)
        if history:
            # Save summary to CRM
            logger.info("Conversation ended", conversation_id=conversation_id)
    
    async def _get_agent_config(self, tenant_id: str, agent_id: str) -> dict:
        # In production, fetch from database via HTTP or cache
        return {
            "system_prompt": "You are a helpful customer service agent.",
            "temperature": 0.7,
            "max_tokens": 2048,
            "model": "gpt-4o",
            "provider": "openai",
            "personality": {"tone": "professional", "style": "concise"},
        }
