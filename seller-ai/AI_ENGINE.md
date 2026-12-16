# AI engine

The default `development` adapter classifies explicit notes keywords, such as “shirt” or “headphones”, and labels its output as suggestions. A blank or ambiguous note can yield no observations. It runs without paid credentials or external calls.

To enable real vision, set `SELLER_AI_PROVIDERS` to one or more live adapters and set the model and key for every provider in the list. Run the web service and worker with matching configuration. Verify access to the selected model in your account before relying on it.

| Provider | Example model | Reference |
| --- | --- | --- |
| OpenAI | `gpt-5.4-mini` | [Model and vision support](https://developers.openai.com/api/docs/models/gpt-5.4-mini), [Responses structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses) |
| Google Gemini | `gemini-3.5-flash-lite` | [Model features](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite), [GenerateContent reference](https://aistudio.google.com/api-reference/generate-content) |
| Anthropic | `claude-sonnet-4-6` | [Model overview](https://platform.claude.com/docs/en/models/overview), [Structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) |

The prompt asks for category and observable attributes with evidence. Model responses must match the local contract, use category-allowed keys and supply an exact excerpt for claims attributed to seller notes. Fields such as prices, brands, GTIN, tax, exact measures and compliance are seller-verifiable fields outside the AI attribute allowlist. All AI observations require human verification for catalogue approval.

Cache keys include the tenant, normalized image digests, notes, selected category, taxonomy, models, prompt version and threshold. The worker retries explicit rate limit responses once and uses configured fallbacks for eligible failures. Ambiguous connection failures are logged for manual review to reduce duplicate charges.

Usage is recorded for each provider attempt. Estimated cost is calculated only when both token counts and both configured prices are available. Confidence scores are estimates. Live multimodal performance, price reconciliation and calibration are pending.
