from pydantic_settings import BaseSettings
from functools import lru_cache

class Settings(BaseSettings):
    # App
    environment: str = "development"
    debug: bool = True
    
    # Database
    database_url: str = "postgresql+asyncpg://ai_employee:ai_employee_secret@localhost:5432/ai_employee"
    
    # Redis
    redis_host: str = "localhost"
    redis_port: int = 6379
    redis_password: str = "ai_employee_redis"
    
    # RabbitMQ
    rabbitmq_url: str = "amqp://ai_employee:ai_employee_rabbit@localhost:5672"
    
    # Qdrant (Vector DB)
    qdrant_host: str = "localhost"
    qdrant_port: int = 6333
    
    # MinIO
    minio_endpoint: str = "localhost"
    minio_port: int = 9000
    minio_access_key: str = "minioadmin"
    minio_secret_key: str = "minioadmin"
    
    # AI Services
    openai_api_key: str = ""
    openai_model: str = "gpt-4o"
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-3-sonnet-20240229"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-pro"
    
    # Embeddings
    embedding_model: str = "text-embedding-3-small"
    embedding_dimensions: int = 1536
    
    # Service URLs
    knowledge_service_url: str = "http://knowledge-service:3008"
    calendar_service_url: str = "http://calendar-service:3006"
    crm_service_url: str = "http://crm-service:3007"
    
    class Config:
        env_file = ".env"

@lru_cache()
def get_settings() -> Settings:
    return Settings()
