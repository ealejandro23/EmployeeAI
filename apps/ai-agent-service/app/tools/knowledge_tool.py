import httpx
from typing import List, Dict
from app.config.settings import get_settings

settings = get_settings()

class KnowledgeTool:
    def __init__(self):
        self.base_url = settings.knowledge_service_url
    
    async def search(self, tenant_id: str, query: str, limit: int = 5) -> List[Dict]:
        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/api/v1/knowledge/search",
                    json={
                        "tenantId": tenant_id,
                        "query": query,
                        "limit": limit,
                    },
                    timeout=5.0,
                )
                if response.status_code == 200:
                    data = response.json()
                    return data.get("data", {}).get("results", [])
        except Exception as e:
            # Fallback: return empty results
            pass
        return []
