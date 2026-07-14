from langchain_openai import OpenAIEmbeddings
from app.config.settings import get_settings

settings = get_settings()

def get_embeddings():
    return OpenAIEmbeddings(
        model=settings.embedding_model,
        api_key=settings.openai_api_key,
        dimensions=settings.embedding_dimensions,
    )
