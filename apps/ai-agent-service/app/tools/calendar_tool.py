import httpx
from typing import Dict, Optional
from app.config.settings import get_settings

settings = get_settings()

class CalendarTool:
    def __init__(self):
        self.base_url = settings.calendar_service_url
    
    async def check_availability(self, tenant_id: str, date: str, time: str) -> Dict:
        try:
            async with httpx.AsyncClient() as client:
                response = await client.get(
                    f"{self.base_url}/api/v1/calendar/availability",
                    params={"tenantId": tenant_id, "date": date, "time": time},
                    timeout=5.0,
                )
                if response.status_code == 200:
                    return response.json().get("data", {})
        except:
            pass
        return {"available": True}
    
    async def create_appointment(self, tenant_id: str, data: dict) -> Dict:
        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/api/v1/calendar/appointments",
                    json={"tenantId": tenant_id, **data},
                    timeout=5.0,
                )
                if response.status_code == 201:
                    return response.json().get("data", {})
        except:
            pass
        return {"error": "Could not create appointment"}
    
    async def get_available_slots(self, tenant_id: str, date: str) -> list:
        try:
            async with httpx.AsyncClient() as client:
                response = await client.get(
                    f"{self.base_url}/api/v1/calendar/slots",
                    params={"tenantId": tenant_id, "date": date},
                    timeout=5.0,
                )
                if response.status_code == 200:
                    return response.json().get("data", {}).get("slots", [])
        except:
            pass
        return []
