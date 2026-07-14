from typing import TypedDict, Annotated, Sequence
from langchain_core.messages import BaseMessage, HumanMessage, AIMessage, SystemMessage
from langgraph.graph import StateGraph, END
from langgraph.graph.message import add_messages
import structlog

from app.core.llm_factory import get_llm
from app.tools.knowledge_tool import KnowledgeTool
from app.tools.calendar_tool import CalendarTool
from app.tools.crm_tool import CRMTool

logger = structlog.get_logger()

class AgentState(TypedDict):
    messages: Annotated[Sequence[BaseMessage], add_messages]
    context: dict
    response: str
    confidence: float
    intent: str
    handoff: bool
    handoff_reason: str

class CustomerServiceAgent:
    def __init__(
        self,
        tenant_id: str,
        agent_config: dict,
        channel: str,
        knowledge_tool: KnowledgeTool,
        calendar_tool: CalendarTool,
        crm_tool: CRMTool,
    ):
        self.tenant_id = tenant_id
        self.agent_config = agent_config
        self.channel = channel
        self.knowledge_tool = knowledge_tool
        self.calendar_tool = calendar_tool
        self.crm_tool = crm_tool
        self.llm = get_llm(
            provider=agent_config.get("provider", "openai"),
            model=agent_config.get("model"),
            temperature=agent_config.get("temperature", 0.7),
            max_tokens=agent_config.get("max_tokens", 2048),
        )
        self.graph = self._build_graph()
    
    def _build_graph(self) -> StateGraph:
        graph = StateGraph(AgentState)
        
        # Nodes
        graph.add_node("analyze_intent", self._analyze_intent)
        graph.add_node("retrieve_knowledge", self._retrieve_knowledge)
        graph.add_node("generate_response", self._generate_response)
        graph.add_node("check_handoff", self._check_handoff)
        
        # Edges
        graph.set_entry_point("analyze_intent")
        graph.add_edge("analyze_intent", "retrieve_knowledge")
        graph.add_edge("retrieve_knowledge", "generate_response")
        graph.add_edge("generate_response", "check_handoff")
        graph.add_conditional_edges(
            "check_handoff",
            self._should_handoff,
            {
                "handoff": END,
                "respond": END,
            }
        )
        
        return graph.compile()
    
    async def _analyze_intent(self, state: AgentState) -> dict:
        messages = state["messages"]
        last_message = messages[-1].content if messages else ""
        
        intent_prompt = f"""Analyze the following customer message and identify the intent.
        Return ONLY one of these intents as JSON: {{"intent": "intent_name"}}
        
        Possible intents:
        - greeting: Customer says hello or introduces themselves
        - question: Customer asks about services, hours, pricing, etc.
        - appointment: Customer wants to schedule or modify an appointment
        - quote: Customer requests a quote or pricing
        - complaint: Customer has a complaint or issue
        - info_request: Customer needs specific information
        - goodbye: Customer says goodbye
        - other: Anything else
        
        Message: {last_message}"""
        
        response = await self.llm.ainvoke([SystemMessage(content=intent_prompt)])
        
        try:
            import json
            intent_data = json.loads(response.content)
            intent = intent_data.get("intent", "other")
        except:
            intent = "other"
        
        return {"context": {**state.get("context", {}), "intent": intent}}
    
    async def _retrieve_knowledge(self, state: AgentState) -> dict:
        messages = state["messages"]
        last_message = messages[-1].content if messages else ""
        context = state.get("context", {})
        intent = context.get("intent", "other")
        
        # Only search knowledge for relevant intents
        if intent in ["question", "info_request", "greeting"]:
            results = await self.knowledge_tool.search(
                tenant_id=self.tenant_id,
                query=last_message,
                limit=3,
            )
            return {"context": {**context, "knowledge_results": results}}
        
        return {"context": context}
    
    async def _generate_response(self, state: AgentState) -> dict:
        messages = state["messages"]
        context = state.get("context", {})
        knowledge_results = context.get("knowledge_results", [])
        
        system_prompt = self._build_system_prompt(knowledge_results)
        
        full_messages = [SystemMessage(content=system_prompt)] + list(messages)
        response = await self.llm.ainvoke(full_messages)
        
        # Calculate confidence based on response characteristics
        confidence = 0.85
        if knowledge_results:
            confidence = min(0.95, confidence + 0.1)
        
        return {
            "response": response.content,
            "confidence": confidence,
        }
    
    async def _check_handoff(self, state: AgentState) -> dict:
        context = state.get("context", {})
        intent = context.get("intent", "other")
        confidence = state.get("confidence", 0.85)
        
        handoff = False
        handoff_reason = ""
        
        # Handoff conditions
        if intent == "complaint":
            handoff = True
            handoff_reason = "Customer has a complaint"
        elif confidence < 0.5:
            handoff = True
            handoff_reason = "Low confidence response"
        
        return {
            "handoff": handoff,
            "handoff_reason": handoff_reason,
        }
    
    def _should_handoff(self, state: AgentState) -> str:
        return "handoff" if state.get("handoff", False) else "respond"
    
    def _build_system_prompt(self, knowledge_results: list) -> str:
        base_prompt = self.agent_config.get("system_prompt", "You are a helpful assistant.")
        personality = self.agent_config.get("personality", {})
        tone = personality.get("tone", "professional")
        style = personality.get("style", "concise")
        
        knowledge_context = ""
        if knowledge_results:
            knowledge_context = "\n\nRelevant knowledge:\n"
            for i, result in enumerate(knowledge_results, 1):
                knowledge_context += f"{i}. {result.get('content', '')}\n"
        
        return f"""{base_prompt}

Tone: {tone}
Style: {style}
Channel: {self.channel}

{knowledge_context}

Important guidelines:
- Always respond in the same language as the customer
- Be helpful, concise, and professional
- If you cannot help with something, offer to connect them with a human agent
- For appointment scheduling, collect: name, phone, preferred date/time, reason for visit
- Never make up information - use the knowledge base when available
"""
    
    async def run(self, message: str, history: list, customer_id: str = None) -> dict:
        # Build messages
        messages = []
        
        # Add history
        for msg in history[-10:]:  # Last 10 messages for context
            if msg.get("role") == "CUSTOMER":
                messages.append(HumanMessage(content=msg["content"]))
            elif msg.get("role") == "AI":
                messages.append(AIMessage(content=msg["content"]))
        
        # Add current message
        messages.append(HumanMessage(content=message))
        
        # Run the graph
        initial_state = {
            "messages": messages,
            "context": {"customer_id": customer_id, "tenant_id": self.tenant_id},
            "response": "",
            "confidence": 0.0,
            "intent": "",
            "handoff": False,
            "handoff_reason": "",
        }
        
        result = await self.graph.ainvoke(initial_state)
        
        return {
            "content": result.get("response", "I'm sorry, I couldn't process your request. Let me connect you with a team member."),
            "confidence": result.get("confidence", 0.5),
            "intent": result.get("intent", ""),
            "handoff": result.get("handoff", False),
            "handoff_reason": result.get("handoff_reason", ""),
        }
