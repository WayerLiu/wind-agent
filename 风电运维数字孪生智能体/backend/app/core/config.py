"""Application configuration.

Reads settings from environment variables (optionally via a .env file) so that
LLM API keys and CORS origins are never hard-coded.
"""
from functools import lru_cache
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # --- General ---
    app_name: str = "Wind Farm O&M Agent & Digital Twin API"
    api_prefix: str = "/api"

    # --- CORS ---
    # Comma-separated list in the env var, e.g. CORS_ORIGINS="http://localhost:5173,http://localhost:3000"
    cors_origins: List[str] = Field(
        default=["http://localhost:5173", "http://localhost:3000"]
    )

    # --- LLM / Agent backend ---
    # provider: one of "mock" | "openai" | "dify"
    llm_provider: str = "mock"
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"
    dify_api_key: str = ""
    dify_base_url: str = "https://api.dify.ai/v1"


@lru_cache
def get_settings() -> Settings:
    return Settings()
