"""Marketplace identities and the contract for future template-backed adapters."""
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class TemplateIdentity:
    marketplace: str
    category: str
    version: str
    sha256: str
    sheet: str
    header_row: int
    first_row: int


class MarketplaceAdapter(Protocol):
    def validate(self, template: TemplateIdentity, workbook: bytes, products: list[dict]) -> list[dict]:
        """Report validation issues against a specific, supplied seller template."""
        ...

    def render(self, template: TemplateIdentity, workbook: bytes, products: list[dict]) -> bytes:
        """Preserve the original workbook or raise an explicit preservation error."""
        ...


MARKETPLACES = {
    "amazon_in": "Amazon India",
    "flipkart": "Flipkart / Shopsy",
    "myntra": "Myntra",
    "meesho": "Meesho",
}

# Shopsy uses Flipkart seller templates and QC; keep a single export channel.
CHANNEL_NOTES = {
    "flipkart": "Shopsy listings share Flipkart templates, thickness/HSN checks, and QC evidence.",
}
