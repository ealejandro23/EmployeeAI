from langchain_core.language_models import BaseChatModel
from langchain_openai import ChatOpenAI
from app.config.settings import get_settings

settings = get_settings()

def get_llm(provider: str = "openai", model: str = None, temperature: float = 0.7, max_tokens: int = 2048) -> BaseChatModel:
    if provider == "openai":
        return ChatOpenAI(
            model=model or settings.openai_model,
            api_key=settings.openai_api_key,
            temperature=temperature,
            max_tokens=max_tokens,
        )
    elif provider == "anthropic":
        from langchain_community.chat_models import ChatAnthropic
        return ChatAnthropic(
            model=model or settings.anthropic_model,
            api_key=settings.anthropic_api_key,
            temperature=temperature,
            max_tokens=max_tokens,
        )
    else:
        return ChatOpenAI(
            model=settings.openai_model,
            api_key=settings.openai_api_key,
            temperature=temperature,
            max_tokens=max_tokens,
        )
