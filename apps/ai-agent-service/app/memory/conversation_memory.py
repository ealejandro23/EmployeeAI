import json
import redis.asyncio as redis
from typing import List, Dict, Optional
from app.config.settings import get_settings

settings = get_settings()

class ConversationMemory:
    def __init__(self):
        self.redis = redis.Redis(
            host=settings.redis_host,
            port=settings.redis_port,
            password=settings.redis_password,
            decode_responses=True,
        )
        self.max_history = 50
        self.ttl = 86400 * 7  # 7 days
    
    async def get_history(self, conversation_id: str) -> List[Dict]:
        key = f"conversation:{conversation_id}:history"
        history = await self.redis.lrange(key, 0, -1)
        return [json.loads(msg) for msg in history]
    
    async def add_message(self, conversation_id: str, role: str, content: str, metadata: dict = None):
        key = f"conversation:{conversation_id}:history"
        message = {
            "role": role,
            "content": content,
            "metadata": metadata or {},
        }
        await self.redis.rpush(key, json.dumps(message))
        await self.redis.expire(key, self.ttl)
        
        # Trim history
        await self.redis.ltrim(key, -self.max_history, -1)
    
    async def get_context(self, conversation_id: str) -> dict:
        key = f"conversation:{conversation_id}:context"
        data = await self.redis.hgetall(key)
        return data
    
    async def set_context(self, conversation_id: str, context: dict):
        key = f"conversation:{conversation_id}:context"
        for field, value in context.items():
            await self.redis.hset(key, field, str(value))
        await self.redis.expire(key, self.ttl)
    
    async def clear(self, conversation_id: str):
        await self.redis.delete(
            f"conversation:{conversation_id}:history",
            f"conversation:{conversation_id}:context",
        )
