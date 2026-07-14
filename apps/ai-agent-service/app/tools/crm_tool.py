import httpx
from typing import Dict, Optional
from app.config.settings import get_settings

settings = get_settings()

class CRMTool:
    def __init__(self):
        self.base_url = settings.crm_service_url
    
    async def get_customer(self, tenant_id: str, customer_id: str) -> Optional[Dict]:
        try:
            async with httpx.AsyncClient() as client:
                response = await client.get(
                    f"{self.base_url}/api/v1/customers/{customer_id}",
                    params={"tenantId": tenant_id},
                    timeout=5.0,
                )
                if response.status_code == 200:
                    return response.json().get("data")
        except:
            pass
        return None
    
    async def update_customer(self, tenant_id: str, customer_id: str, data: dict) -> Dict:
        try:
            async with httpx.AsyncClient() as client:
                response = await client.put(
                    f"{self.base_url}/api/v1/customers/{customer_id}",
                    json={"tenantId": tenant_id, **data},
                    timeout=5.0,
                )
                if response.status_code == 200:
                    return response.json().get("data")
        except:
            pass
        return {}
    
    async def log_interaction(self, tenant_id: str, customer_id: str, data: dict) -> Dict:
        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/api/v1/customers/{customer_id}/interactions",
                    json={"tenantId": tenant_id, **data},
                    timeout=5.0,
                )
                if response.status_code == 201:
                    return response.json().get("data")
        except:
            pass
        return {}
